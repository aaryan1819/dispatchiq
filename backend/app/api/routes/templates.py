import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_async_db
from app.models import NotificationChannel, Template
from app.schemas import TemplateCreate, TemplateOut, TemplateUpdate

router = APIRouter(prefix="/templates", tags=["Templates"])


@router.get("", response_model=list[TemplateOut])
async def list_templates(
    channel: NotificationChannel | None = Query(default=None),
    db: AsyncSession = Depends(get_async_db),
):
    stmt = select(Template).order_by(Template.created_at.desc())
    if channel is not None:
        stmt = stmt.where(Template.channel == channel)
    rows = (await db.scalars(stmt)).all()
    return [TemplateOut.model_validate(row) for row in rows]


@router.post("", response_model=TemplateOut, status_code=status.HTTP_201_CREATED)
async def create_template(
    payload: TemplateCreate,
    db: AsyncSession = Depends(get_async_db),
):
    template = Template(
        id=uuid.uuid4(),
        name=payload.name.strip(),
        channel=payload.channel,
        subject=payload.subject,
        body=payload.body,
        created_at=datetime.now(timezone.utc),
    )
    db.add(template)
    try:
        await db.commit()
        await db.refresh(template)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A template named '{payload.name}' already exists.",
        )
    return TemplateOut.model_validate(template)


@router.get("/{template_id}", response_model=TemplateOut)
async def get_template(
    template_id: uuid.UUID,
    db: AsyncSession = Depends(get_async_db),
):
    template = await db.get(Template, template_id)
    if template is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Template {template_id} not found.",
        )
    return TemplateOut.model_validate(template)


async def _apply_template_update(
    template_id: uuid.UUID,
    payload: TemplateUpdate,
    db: AsyncSession,
) -> TemplateOut:
    template = await db.get(Template, template_id)
    if template is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Template {template_id} not found.",
        )

    update_data = payload.model_dump(exclude_unset=True)
    if "name" in update_data and update_data["name"] is not None:
        update_data["name"] = update_data["name"].strip()

    for field, value in update_data.items():
        setattr(template, field, value)

    try:
        await db.commit()
        await db.refresh(template)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A template named '{update_data.get('name')}' already exists.",
        )
    return TemplateOut.model_validate(template)


@router.put("/{template_id}", response_model=TemplateOut)
async def update_template(
    template_id: uuid.UUID,
    payload: TemplateUpdate,
    db: AsyncSession = Depends(get_async_db),
):
    return await _apply_template_update(template_id, payload, db)


@router.patch("/{template_id}", response_model=TemplateOut)
async def patch_template(
    template_id: uuid.UUID,
    payload: TemplateUpdate,
    db: AsyncSession = Depends(get_async_db),
):
    return await _apply_template_update(template_id, payload, db)


@router.delete("/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_template(
    template_id: uuid.UUID,
    db: AsyncSession = Depends(get_async_db),
):
    template = await db.get(Template, template_id)
    if template is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Template {template_id} not found.",
        )
    await db.delete(template)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
