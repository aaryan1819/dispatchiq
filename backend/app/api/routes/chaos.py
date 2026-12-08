from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_async_db
from app.models import NotificationChannel, ProviderConfig
from app.schemas import ChaosToggleRequest, ProviderConfigOut

router = APIRouter(prefix="/chaos", tags=["Chaos Engineering"])


async def _ensure_provider_configs(db: AsyncSession) -> list[ProviderConfig]:
    existing = (await db.scalars(select(ProviderConfig))).all()
    existing_map = {cfg.channel: cfg for cfg in existing}
    created_any = False
    now = datetime.now(timezone.utc)

    for ch in (
        NotificationChannel.EMAIL,
        NotificationChannel.SMS,
        NotificationChannel.PUSH,
    ):
        if ch not in existing_map:
            cfg = ProviderConfig(
                channel=ch,
                is_outage=False,
                failure_rate=0.0,
                artificial_latency_ms=0,
                updated_at=now,
            )
            db.add(cfg)
            existing_map[ch] = cfg
            created_any = True

    if created_any:
        await db.commit()
        for cfg in existing_map.values():
            await db.refresh(cfg)

    return [
        existing_map[NotificationChannel.EMAIL],
        existing_map[NotificationChannel.SMS],
        existing_map[NotificationChannel.PUSH],
    ]


@router.get("", response_model=list[ProviderConfigOut])
async def get_chaos_configs(db: AsyncSession = Depends(get_async_db)):
    configs = await _ensure_provider_configs(db)
    return [ProviderConfigOut.model_validate(c) for c in configs]


@router.post("/toggle", response_model=ProviderConfigOut)
async def toggle_chaos(
    payload: ChaosToggleRequest,
    db: AsyncSession = Depends(get_async_db),
):
    await _ensure_provider_configs(db)
    config = await db.get(ProviderConfig, payload.channel)
    assert config is not None

    if payload.is_outage is not None:
        config.is_outage = payload.is_outage
    elif payload.failure_rate is None and payload.artificial_latency_ms is None:
        config.is_outage = not config.is_outage

    if payload.failure_rate is not None:
        config.failure_rate = payload.failure_rate
    if payload.artificial_latency_ms is not None:
        config.artificial_latency_ms = payload.artificial_latency_ms

    config.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(config)
    return ProviderConfigOut.model_validate(config)
