import logging
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal
from app.models import (
    Notification,
    NotificationChannel,
    NotificationStatus,
    ProviderConfig,
    Template,
)
from app.utils import render_template_text

logger = logging.getLogger("dispatchiq.seed")

SEED_TEMPLATES = [
    {
        "name": "otp_verification",
        "channel": NotificationChannel.SMS,
        "subject": None,
        "body": (
            "DispatchIQ: Your verification code is {{otp}}. "
            "Valid for {{minutes}} minutes. Never share this code."
        ),
    },
    {
        "name": "payment_receipt",
        "channel": NotificationChannel.EMAIL,
        "subject": "Payment Receipt #{{transaction_id}} — {{amount}}",
        "body": (
            "Hi {{name}}, thank you for your payment of {{amount}} for {{plan}}. "
            "Transaction reference: {{transaction_id}}."
        ),
    },
    {
        "name": "security_alert",
        "channel": NotificationChannel.EMAIL,
        "subject": "Security Alert: New sign-in detected for {{name}}",
        "body": (
            "Hello {{name}}, a new sign-in was detected from {{location}} on {{device}}. "
            "If this was not you, reset your credentials immediately."
        ),
    },
    {
        "name": "promo_blast",
        "channel": NotificationChannel.PUSH,
        "subject": "{{title}}",
        "body": (
            "Hey {{name}}! {{offer_text}} Use promo code {{promo_code}} before midnight."
        ),
    },
]


async def seed_database(db: AsyncSession) -> None:
    """Idempotently seed provider configs, templates, and 30 historical notifications."""
    now = datetime.now(timezone.utc)

    # 1. Provider configs
    existing_configs = {
        cfg.channel: cfg for cfg in (await db.scalars(select(ProviderConfig))).all()
    }
    for channel in (
        NotificationChannel.EMAIL,
        NotificationChannel.SMS,
        NotificationChannel.PUSH,
    ):
        if channel not in existing_configs:
            db.add(
                ProviderConfig(
                    channel=channel,
                    is_outage=False,
                    failure_rate=0.0,
                    artificial_latency_ms=0,
                    updated_at=now,
                )
            )
    await db.flush()

    # 2. Templates
    existing_templates = {
        t.name: t for t in (await db.scalars(select(Template))).all()
    }
    templates_by_name: dict[str, Template] = dict(existing_templates)

    for tmpl_data in SEED_TEMPLATES:
        if tmpl_data["name"] not in templates_by_name:
            tmpl = Template(
                id=uuid.uuid4(),
                name=tmpl_data["name"],
                channel=tmpl_data["channel"],
                subject=tmpl_data["subject"],
                body=tmpl_data["body"],
                created_at=now - timedelta(hours=2),
            )
            db.add(tmpl)
            templates_by_name[tmpl.name] = tmpl
    await db.flush()

    # 3. Historical notifications (only when table is empty)
    existing_count = int(
        await db.scalar(select(func.count(Notification.id))) or 0
    )
    if existing_count > 0:
        await db.commit()
        logger.info("Seed skipped notifications: %d records already exist.", existing_count)
        return

    sample_scenarios = [
        (
            "otp_verification",
            NotificationChannel.SMS,
            "+919876543210",
            {"otp": "482910", "minutes": "5"},
            NotificationStatus.DELIVERED,
            0,
            None,
        ),
        (
            "payment_receipt",
            NotificationChannel.EMAIL,
            "ananya.sharma@example.com",
            {
                "name": "Ananya",
                "amount": "$49.00",
                "plan": "DispatchIQ Pro",
                "transaction_id": "TXN-88412",
            },
            NotificationStatus.DELIVERED,
            0,
            None,
        ),
        (
            "security_alert",
            NotificationChannel.EMAIL,
            "rohan.verma@example.com",
            {
                "name": "Rohan",
                "location": "Bengaluru, IN",
                "device": "Chrome on Windows 11",
            },
            NotificationStatus.DELIVERED,
            1,
            None,
        ),
        (
            "promo_blast",
            NotificationChannel.PUSH,
            "device-token-ios-9f1a2b",
            {
                "title": "Flash Cloud Credits",
                "name": "Priya",
                "offer_text": "Claim 25% off worker clusters today.",
                "promo_code": "IQFLASH25",
            },
            NotificationStatus.DELIVERED,
            0,
            None,
        ),
        (
            "otp_verification",
            NotificationChannel.SMS,
            "+919811223344",
            {"otp": "731904", "minutes": "5"},
            NotificationStatus.FAILED,
            3,
            (
                "[2026-12-08T14:32:01Z] Retry 1/3 scheduled in 2s | Error: SMS provider is in simulated outage (HTTP 503)\n"
                "[2026-12-08T14:32:03Z] Retry 2/3 scheduled in 4s | Error: SMS provider is in simulated outage (HTTP 503)\n"
                "[2026-12-08T14:32:07Z] Retry 3/3 scheduled in 8s | Error: SMS provider is in simulated outage (HTTP 503)\n"
                "[2026-12-08T14:32:15Z] Max retries (3) exhausted. Moved to Dead-Letter (FAILED) | Final error: SMS gateway timeout"
            ),
        ),
        (
            "payment_receipt",
            NotificationChannel.EMAIL,
            "vikram.patel@example.com",
            {
                "name": "Vikram",
                "amount": "$129.00",
                "plan": "Enterprise Tier",
                "transaction_id": "TXN-88429",
            },
            NotificationStatus.DELIVERED,
            0,
            None,
        ),
        (
            "security_alert",
            NotificationChannel.EMAIL,
            "meera.iyer@example.com",
            {
                "name": "Meera",
                "location": "Mumbai, IN",
                "device": "Safari on macOS",
            },
            NotificationStatus.FAILED,
            3,
            (
                "[2026-12-08T14:40:10Z] Retry 1/3 scheduled in 2s | Error: SMTP relay connection refused\n"
                "[2026-12-08T14:40:12Z] Retry 2/3 scheduled in 4s | Error: SMTP relay connection refused\n"
                "[2026-12-08T14:40:16Z] Retry 3/3 scheduled in 8s | Error: SMTP relay connection refused\n"
                "[2026-12-08T14:40:24Z] Max retries (3) exhausted. Moved to Dead-Letter (FAILED) | Final error: SMTP relay unreachable"
            ),
        ),
        (
            "promo_blast",
            NotificationChannel.PUSH,
            "device-token-and-4c8d1e",
            {
                "title": "Weekend Upgrade",
                "name": "Kabir",
                "offer_text": "Unlock priority queues for free.",
                "promo_code": "PRIORITY0",
            },
            NotificationStatus.RETRYING,
            2,
            (
                "[2026-12-08T14:52:04Z] Retry 1/3 scheduled in 2s | Error: FCM upstream 503 Unavailable\n"
                "[2026-12-08T14:52:06Z] Retry 2/3 scheduled in 4s | Error: FCM upstream 503 Unavailable"
            ),
        ),
        (
            "otp_verification",
            NotificationChannel.SMS,
            "+919900112233",
            {"otp": "194822", "minutes": "10"},
            NotificationStatus.RETRYING,
            1,
            "[2026-12-08T14:55:11Z] Retry 1/3 scheduled in 2s | Error: SMS carrier rate limit exceeded (429)",
        ),
        (
            "payment_receipt",
            NotificationChannel.EMAIL,
            "sara.khan@example.com",
            {
                "name": "Sara",
                "amount": "$19.00",
                "plan": "Starter Plan",
                "transaction_id": "TXN-88441",
            },
            NotificationStatus.QUEUED,
            0,
            None,
        ),
    ]

    # Build 30 notifications spread across the last 28 minutes
    statuses_distribution = [
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.FAILED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.FAILED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.FAILED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.RETRYING,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.FAILED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.RETRYING,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.DELIVERED,
        NotificationStatus.QUEUED,
    ]

    for idx in range(30):
        base_tmpl_name, channel, recipient, variables, _, default_retry, default_err = (
            sample_scenarios[idx % len(sample_scenarios)]
        )
        status = statuses_distribution[idx]
        tmpl = templates_by_name[base_tmpl_name]

        created_at = now - timedelta(minutes=28 - int((idx / 29) * 27))
        updated_at = created_at + timedelta(seconds=2 if status == NotificationStatus.DELIVERED else 14)

        retry_count = 0
        error_log = None
        if status == NotificationStatus.FAILED:
            retry_count = 3
            error_log = default_err or (
                f"[{created_at.strftime('%Y-%m-%dT%H:%M:%SZ')}] Retry 1/3 scheduled in 2s | Error: Provider timeout\n"
                f"[{created_at.strftime('%Y-%m-%dT%H:%M:%SZ')}] Retry 2/3 scheduled in 4s | Error: Provider timeout\n"
                f"[{created_at.strftime('%Y-%m-%dT%H:%M:%SZ')}] Retry 3/3 scheduled in 8s | Error: Provider timeout\n"
                f"[{updated_at.strftime('%Y-%m-%dT%H:%M:%SZ')}] Max retries (3) exhausted. Moved to Dead-Letter (FAILED)"
            )
        elif status == NotificationStatus.RETRYING:
            retry_count = default_retry or 1
            error_log = default_err or (
                f"[{updated_at.strftime('%Y-%m-%dT%H:%M:%SZ')}] Retry 1/3 scheduled in 2s | Error: Transient gateway error"
            )

        rendered_subject = (
            render_template_text(tmpl.subject, variables) if tmpl.subject else None
        )
        rendered_body = render_template_text(tmpl.body, variables)

        notif = Notification(
            id=uuid.uuid4(),
            idempotency_key=f"seed-{base_tmpl_name}-{idx + 1:03d}",
            channel=channel,
            recipient=recipient if idx < 10 else f"{idx + 1}-{recipient}",
            template_id=tmpl.id,
            payload={
                "template_name": tmpl.name,
                "subject": rendered_subject,
                "variables": variables,
            },
            rendered_content=rendered_body,
            status=status,
            retry_count=retry_count,
            max_retries=3,
            error_log=error_log,
            created_at=created_at,
            updated_at=updated_at,
        )
        db.add(notif)

    await db.commit()
    logger.info("Seeded 4 templates, 3 provider configs, and 30 historical notifications.")


async def main() -> None:
    async with AsyncSessionLocal() as session:
        await seed_database(session)


if __name__ == "__main__":
    import asyncio

    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
