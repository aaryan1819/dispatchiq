import logging
import random
import smtplib
import time
import uuid
from email.message import EmailMessage

from app.config import get_settings
from app.models import NotificationChannel, ProviderConfig

logger = logging.getLogger("dispatchiq.providers")
settings = get_settings()


class ProviderDeliveryError(Exception):
    """Raised when a notification channel provider fails or is in simulated outage."""


def _apply_chaos_and_latency(
    channel: NotificationChannel, config: ProviderConfig | None
) -> None:
    base_latency_s = 0.08
    extra_latency_s = (
        (config.artificial_latency_ms / 1000.0)
        if config and config.artificial_latency_ms > 0
        else 0.0
    )
    time.sleep(base_latency_s + extra_latency_s)

    if config is not None:
        if config.is_outage:
            raise ProviderDeliveryError(
                f"{channel.value} provider is in simulated outage (HTTP 503 Service Unavailable)"
            )
        if config.failure_rate > 0 and random.random() < config.failure_rate:
            raise ProviderDeliveryError(
                f"{channel.value} transient gateway timeout "
                f"(configured failure_rate={config.failure_rate:.0%})"
            )


def send_email(
    recipient: str,
    subject: str | None,
    rendered_content: str,
    config: ProviderConfig | None,
) -> str:
    _apply_chaos_and_latency(NotificationChannel.EMAIL, config)
    msg_id = f"smtp-{uuid.uuid4().hex[:12]}"
    resolved_subject = subject or "DispatchIQ Notification"

    if settings.smtp_host:
        email_msg = EmailMessage()
        email_msg["From"] = f"DispatchIQ <{settings.smtp_from}>"
        email_msg["To"] = recipient
        email_msg["Subject"] = resolved_subject
        email_msg["Message-ID"] = f"<{msg_id}@dispatchiq.local>"
        email_msg.set_content(rendered_content)
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=5) as server:
            server.send_message(email_msg)

    logger.info(
        "[EMAIL ADAPTER] Delivered id=%s to=%s subject=%r via=%s body=%r",
        msg_id,
        recipient,
        resolved_subject,
        f"{settings.smtp_host}:{settings.smtp_port}" if settings.smtp_host else "mock",
        rendered_content[:140],
    )
    return msg_id


def send_sms(
    recipient: str,
    rendered_content: str,
    config: ProviderConfig | None,
) -> str:
    _apply_chaos_and_latency(NotificationChannel.SMS, config)
    msg_id = f"sms-{uuid.uuid4().hex[:12]}"
    logger.info(
        "[SMS GATEWAY] Delivered id=%s to=%s body=%r",
        msg_id,
        recipient,
        rendered_content[:140],
    )
    return msg_id


def send_push(
    recipient: str,
    title: str | None,
    rendered_content: str,
    config: ProviderConfig | None,
) -> str:
    _apply_chaos_and_latency(NotificationChannel.PUSH, config)
    msg_id = f"fcm-{uuid.uuid4().hex[:12]}"
    logger.info(
        "[PUSH SERVICE] Delivered id=%s device=%s title=%r body=%r",
        msg_id,
        recipient,
        title or "DispatchIQ Notification",
        rendered_content[:140],
    )
    return msg_id
