import math
import uuid
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import Field
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_async_db
from app.models import (
    Notification,
    NotificationChannel,
    NotificationStatus,
    Template,
)
from app.schemas import (
    BulkNotificationRequest,
    BulkNotificationResponse,
    NotificationCreate,
    NotificationDispatchResponse,
    NotificationOut,
    PaginatedNotifications,
)
from app.utils import render_template_text
from app.workers.tasks import enqueue_notification_task

router = APIRouter(prefix="/notifications", tags=["Notifications"])


async def _resolve_notification_content(
    db: AsyncSession, item: NotificationCreate
) -> tuple[dict, str]:
    """Resolve template (if any) and return (payload_dict, rendered_content)."""
    payload: dict = {
        "variables": item.variables or {},
        "subject": item.subject,
        "message": item.message,
    }

    if item.template_id is not None:
        template = await db.get(Template, item.template_id)
        if template is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Template {item.template_id} not found.",
            )
        if template.channel != item.channel:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Template '{template.name}' is configured for {template.channel.value}, "
                    f"not {item.channel.value}."
                ),
            )
        rendered_body = render_template_text(template.body, item.variables)
        rendered_subject = (
            render_template_text(template.subject, item.variables)
            if template.subject
            else item.subject
        )
        payload["template_name"] = template.name
        payload["subject"] = rendered_subject
        return payload, rendered_body

    return payload, (item.message or "").strip()


def _to_dispatch_response(
    notif: Notification, duplicate_prevented: bool
) -> NotificationDispatchResponse:
    base = NotificationOut.model_validate(notif)
    return NotificationDispatchResponse(
        **base.model_dump(), duplicate_prevented=duplicate_prevented
    )


@router.post(
    "",
    response_model=NotificationDispatchResponse,
    responses={
        200: {"description": "Duplicate prevented via idempotency key"},
        202: {"description": "Notification accepted and queued for delivery"},
    },
)
async def create_notification(
    request: NotificationCreate,
    db: AsyncSession = Depends(get_async_db),
):
    existing = await db.scalar(
        select(Notification).where(
            Notification.idempotency_key == request.idempotency_key
        )
    )
    if existing is not None:
        resp = _to_dispatch_response(existing, duplicate_prevented=True)
        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content=jsonable_encoder(resp),
        )

    payload, rendered_content = await _resolve_notification_content(db, request)
    now = datetime.now(timezone.utc)
    notification = Notification(
        id=uuid.uuid4(),
        idempotency_key=request.idempotency_key,
        channel=request.channel,
        recipient=request.recipient,
        template_id=request.template_id,
        payload=payload,
        rendered_content=rendered_content,
        status=NotificationStatus.QUEUED,
        retry_count=0,
        max_retries=request.max_retries,
        created_at=now,
        updated_at=now,
    )

    try:
        db.add(notification)
        await db.commit()
        await db.refresh(notification)
    except IntegrityError:
        await db.rollback()
        existing_after_race = await db.scalar(
            select(Notification).where(
                Notification.idempotency_key == request.idempotency_key
            )
        )
        if existing_after_race is not None:
            resp = _to_dispatch_response(existing_after_race, duplicate_prevented=True)
            return JSONResponse(
                status_code=status.HTTP_200_OK,
                content=jsonable_encoder(resp),
            )
        raise

    enqueue_notification_task(notification.id, notification.channel)
    resp = _to_dispatch_response(notification, duplicate_prevented=False)
    return JSONResponse(
        status_code=status.HTTP_202_ACCEPTED,
        content=jsonable_encoder(resp),
    )


@router.post(
    "/bulk",
    response_model=BulkNotificationResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def create_bulk_notifications(
    body: BulkNotificationRequest
    | Annotated[list[NotificationCreate], Field(min_length=1, max_length=100)] = Body(...),
    db: AsyncSession = Depends(get_async_db),
):
    items = body.notifications if isinstance(body, BulkNotificationRequest) else body
    if len(items) > 100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Bulk endpoint accepts a maximum of 100 notifications per request.",
        )

    keys = [item.idempotency_key for item in items]
    existing_rows = (
        await db.scalars(
            select(Notification).where(Notification.idempotency_key.in_(keys))
        )
    ).all()
    existing_by_key = {row.idempotency_key: row for row in existing_rows}

    template_ids = {item.template_id for item in items if item.template_id is not None}
    templates_by_id: dict[uuid.UUID, Template] = {}
    if template_ids:
        tmpl_rows = (
            await db.scalars(select(Template).where(Template.id.in_(template_ids)))
        ).all()
        templates_by_id = {t.id: t for t in tmpl_rows}

    results: list[NotificationDispatchResponse] = []
    newly_created: list[Notification] = []
    seen_in_batch: dict[str, Notification] = {}

    now = datetime.now(timezone.utc)
    for item in items:
        if item.idempotency_key in existing_by_key:
            results.append(
                _to_dispatch_response(
                    existing_by_key[item.idempotency_key], duplicate_prevented=True
                )
            )
            continue
        if item.idempotency_key in seen_in_batch:
            results.append(
                _to_dispatch_response(
                    seen_in_batch[item.idempotency_key], duplicate_prevented=True
                )
            )
            continue

        payload: dict = {
            "variables": item.variables or {},
            "subject": item.subject,
            "message": item.message,
        }
        if item.template_id is not None:
            template = templates_by_id.get(item.template_id)
            if template is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Template {item.template_id} not found.",
                )
            if template.channel != item.channel:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Template '{template.name}' expects {template.channel.value}, "
                        f"got {item.channel.value}."
                    ),
                )
            rendered_content = render_template_text(template.body, item.variables)
            payload["template_name"] = template.name
            payload["subject"] = (
                render_template_text(template.subject, item.variables)
                if template.subject
                else item.subject
            )
        else:
            rendered_content = (item.message or "").strip()

        notif = Notification(
            id=uuid.uuid4(),
            idempotency_key=item.idempotency_key,
            channel=item.channel,
            recipient=item.recipient,
            template_id=item.template_id,
            payload=payload,
            rendered_content=rendered_content,
            status=NotificationStatus.QUEUED,
            retry_count=0,
            max_retries=item.max_retries,
            created_at=now,
            updated_at=now,
        )
        db.add(notif)
        newly_created.append(notif)
        seen_in_batch[item.idempotency_key] = notif
        results.append(_to_dispatch_response(notif, duplicate_prevented=False))

    if newly_created:
        await db.commit()
        for notif in newly_created:
            enqueue_notification_task(notif.id, notif.channel)

    queued_count = len(newly_created)
    duplicates_prevented = len(items) - queued_count

    return BulkNotificationResponse(
        total_received=len(items),
        queued_count=queued_count,
        duplicates_prevented=duplicates_prevented,
        results=results,
    )


@router.get("", response_model=PaginatedNotifications)
async def list_notifications(
    status_filter: NotificationStatus | None = Query(default=None, alias="status"),
    channel: NotificationChannel | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_async_db),
):
    conditions = []
    if status_filter is not None:
        conditions.append(Notification.status == status_filter)
    if channel is not None:
        conditions.append(Notification.channel == channel)
    if search and search.strip():
        term = f"%{search.strip()}%"
        conditions.append(
            or_(
                Notification.recipient.ilike(term),
                Notification.idempotency_key.ilike(term),
                Notification.rendered_content.ilike(term),
            )
        )

    count_stmt = select(func.count(Notification.id)).where(*conditions)
    total = int(await db.scalar(count_stmt) or 0)

    offset = (page - 1) * page_size
    data_stmt = (
        select(Notification)
        .where(*conditions)
        .order_by(Notification.created_at.desc())
        .offset(offset)
        .limit(page_size)
    )
    rows = (await db.scalars(data_stmt)).all()
    total_pages = max(1, math.ceil(total / page_size))

    return PaginatedNotifications(
        items=[NotificationOut.model_validate(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get("/{notification_id}", response_model=NotificationOut)
async def get_notification(
    notification_id: uuid.UUID,
    db: AsyncSession = Depends(get_async_db),
):
    notif = await db.get(Notification, notification_id)
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Notification {notification_id} not found.",
        )
    return NotificationOut.model_validate(notif)


@router.post(
    "/{notification_id}/retry",
    response_model=NotificationOut,
    status_code=status.HTTP_202_ACCEPTED,
)
async def retry_notification(
    notification_id: uuid.UUID,
    db: AsyncSession = Depends(get_async_db),
):
    notif = await db.get(Notification, notification_id)
    if notif is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Notification {notification_id} not found.",
        )
    if notif.status != NotificationStatus.FAILED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Only FAILED notifications can be manually retried "
                f"(current status: {notif.status.value})."
            ),
        )

    notif.status = NotificationStatus.QUEUED
    notif.retry_count = 0
    notif.error_log = None
    notif.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(notif)

    enqueue_notification_task(notif.id, notif.channel)
    return NotificationOut.model_validate(notif)
