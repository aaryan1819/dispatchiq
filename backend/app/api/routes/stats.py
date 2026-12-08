from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_async_db
from app.models import Notification, NotificationChannel, NotificationStatus
from app.schemas import (
    ChannelBreakdownItem,
    NotificationOut,
    StatsResponse,
    TimeSeriesPoint,
)

router = APIRouter(prefix="/stats", tags=["Telemetry"])


@router.get("", response_model=StatsResponse)
async def get_stats(db: AsyncSession = Depends(get_async_db)):
    status_rows = (
        await db.execute(
            select(Notification.status, func.count(Notification.id)).group_by(
                Notification.status
            )
        )
    ).all()
    status_counts = {row[0]: int(row[1]) for row in status_rows}

    queued_count = status_counts.get(NotificationStatus.QUEUED, 0)
    processing_count = status_counts.get(NotificationStatus.PROCESSING, 0)
    delivered_count = status_counts.get(NotificationStatus.DELIVERED, 0)
    retrying_count = status_counts.get(NotificationStatus.RETRYING, 0)
    failed_count = status_counts.get(NotificationStatus.FAILED, 0)

    total_sent = (
        queued_count
        + processing_count
        + delivered_count
        + retrying_count
        + failed_count
    )
    active_queue_count = queued_count + processing_count + retrying_count

    settled = delivered_count + failed_count
    delivery_success_rate = (
        round((delivered_count / settled) * 100.0, 2) if settled > 0 else 100.0
    )

    # Channel breakdown
    channel_rows = (
        await db.execute(
            select(
                Notification.channel,
                Notification.status,
                func.count(Notification.id),
            ).group_by(Notification.channel, Notification.status)
        )
    ).all()

    channel_map: dict[NotificationChannel, dict[NotificationStatus, int]] = {
        ch: {} for ch in NotificationChannel
    }
    for ch, st, cnt in channel_rows:
        channel_map[ch][st] = int(cnt)

    channel_breakdown: list[ChannelBreakdownItem] = []
    for ch in (
        NotificationChannel.EMAIL,
        NotificationChannel.SMS,
        NotificationChannel.PUSH,
    ):
        counts = channel_map[ch]
        q = counts.get(NotificationStatus.QUEUED, 0)
        p = counts.get(NotificationStatus.PROCESSING, 0)
        d = counts.get(NotificationStatus.DELIVERED, 0)
        r = counts.get(NotificationStatus.RETRYING, 0)
        f = counts.get(NotificationStatus.FAILED, 0)
        channel_breakdown.append(
            ChannelBreakdownItem(
                channel=ch,
                queued=q,
                processing=p,
                delivered=d,
                retrying=r,
                failed=f,
                total=q + p + d + r + f,
            )
        )

    # Time-series across the last 30 minutes in 15 x 2-minute buckets
    now = datetime.now(timezone.utc)
    bucket_size_seconds = 120
    num_buckets = 15
    window_start = now - timedelta(seconds=bucket_size_seconds * num_buckets)

    # Align window_start cleanly to 2-minute boundary
    epoch = int(window_start.timestamp())
    aligned_start_ts = epoch - (epoch % bucket_size_seconds)
    aligned_start = datetime.fromtimestamp(aligned_start_ts, tz=timezone.utc)

    recent_rows = (
        await db.execute(
            select(Notification.created_at, Notification.status).where(
                Notification.created_at >= aligned_start
            )
        )
    ).all()

    buckets: list[dict] = []
    for idx in range(num_buckets + 1):
        b_time = aligned_start + timedelta(seconds=idx * bucket_size_seconds)
        if b_time > now + timedelta(seconds=bucket_size_seconds):
            break
        buckets.append(
            {
                "start": b_time,
                "label": b_time.strftime("%H:%M"),
                "total": 0,
                "delivered": 0,
                "retrying": 0,
                "failed": 0,
                "queued": 0,
            }
        )

    for created_at, st in recent_rows:
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        delta_s = (created_at - aligned_start).total_seconds()
        idx = int(delta_s // bucket_size_seconds)
        if 0 <= idx < len(buckets):
            bucket = buckets[idx]
            bucket["total"] += 1
            if st == NotificationStatus.DELIVERED:
                bucket["delivered"] += 1
            elif st == NotificationStatus.RETRYING:
                bucket["retrying"] += 1
            elif st == NotificationStatus.FAILED:
                bucket["failed"] += 1
            else:
                bucket["queued"] += 1

    time_series = [
        TimeSeriesPoint(
            timestamp=b["label"],
            total=b["total"],
            delivered=b["delivered"],
            retrying=b["retrying"],
            failed=b["failed"],
            queued=b["queued"],
        )
        for b in buckets
    ]

    recent_activity_rows = (
        await db.scalars(
            select(Notification)
            .order_by(Notification.updated_at.desc())
            .limit(15)
        )
    ).all()

    return StatsResponse(
        total_sent=total_sent,
        delivered_count=delivered_count,
        queued_count=queued_count,
        processing_count=processing_count,
        retrying_count=retrying_count,
        active_queue_count=active_queue_count,
        failed_count=failed_count,
        delivery_success_rate=delivery_success_rate,
        channel_breakdown=channel_breakdown,
        time_series=time_series,
        recent_activity=[
            NotificationOut.model_validate(row) for row in recent_activity_rows
        ],
    )
