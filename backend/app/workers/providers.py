import logging
import random
import smtplib
import time
import uuid
from email.message import EmailMessage

import httpx

from app.config import get_settings
from app.models import NotificationChannel, ProviderConfig

logger = logging.getLogger("dispatchiq.providers")
settings = get_settings()


class ProviderDeliveryError(Exception):
    """Raised when a notification channel provider fails or is in simulated outage."""


def _is_synthetic_bulk_recipient(recipient: str) -> bool:
    """Avoid sending bulk-load synthetic test items to real external providers."""
    lower = recipient.lower()
    return (
        lower.endswith("@example.com")
        or lower.endswith("@example.org")
        or lower.startswith("fcm-device-")
        or lower.startswith("+91980001")
    )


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


def _send_telegram_message(text: str, chat_id: str | None = None) -> bool:
    token = settings.telegram_bot_token.strip()
    target_chat = (chat_id or settings.telegram_chat_id).strip()
    if not token or not target_chat:
        return False

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    try:
        resp = httpx.post(
            url,
            json={"chat_id": target_chat, "text": text},
            timeout=10.0,
        )
        resp.raise_for_status()
        return True
    except httpx.HTTPError as exc:
        raise ProviderDeliveryError(f"Telegram delivery error: {exc}") from exc


def _send_ntfy_message(topic: str, title: str, body: str) -> bool:
    clean_topic = topic.strip().lstrip("/")
    if not clean_topic:
        return False

    base = settings.ntfy_base_url.rstrip("/")
    url = f"{base}/{clean_topic}"
    try:
        resp = httpx.post(
            url,
            content=body.encode("utf-8"),
            headers={"Title": title},
            timeout=10.0,
        )
        resp.raise_for_status()
        return True
    except httpx.HTTPError as exc:
        raise ProviderDeliveryError(f"ntfy.sh delivery error: {exc}") from exc


def send_email(
    recipient: str,
    subject: str | None,
    rendered_content: str,
    config: ProviderConfig | None,
) -> str:
    _apply_chaos_and_latency(NotificationChannel.EMAIL, config)
    msg_id = f"smtp-{uuid.uuid4().hex[:12]}"
    resolved_subject = subject or "DispatchIQ Notification"
    transport = "mock"

    # Skip external authenticated SMTP (e.g., Gmail) for synthetic @example.com load-test addresses
    is_external_auth = bool(settings.smtp_user.strip())
    should_send_smtp = bool(settings.smtp_host.strip()) and not (
        is_external_auth and _is_synthetic_bulk_recipient(recipient)
    )

    if should_send_smtp:
        email_msg = EmailMessage()
        from_addr = settings.smtp_from.strip() or settings.smtp_user.strip()
        email_msg["From"] = f"DispatchIQ <{from_addr}>"
        email_msg["To"] = recipient
        email_msg["Subject"] = resolved_subject
        email_msg["Message-ID"] = f"<{msg_id}@dispatchiq.local>"
        email_msg.set_content(rendered_content)

        try:
            if settings.smtp_use_ssl:
                with smtplib.SMTP_SSL(
                    settings.smtp_host, settings.smtp_port, timeout=15
                ) as server:
                    if settings.smtp_user and settings.smtp_password:
                        server.login(settings.smtp_user, settings.smtp_password)
                    server.send_message(email_msg)
            else:
                with smtplib.SMTP(
                    settings.smtp_host, settings.smtp_port, timeout=15
                ) as server:
                    if settings.smtp_use_tls:
                        server.starttls()
                    if settings.smtp_user and settings.smtp_password:
                        server.login(settings.smtp_user, settings.smtp_password)
                    server.send_message(email_msg)
            transport = f"{settings.smtp_host}:{settings.smtp_port}"
        except (smtplib.SMTPException, OSError) as exc:
            raise ProviderDeliveryError(f"SMTP delivery failed: {exc}") from exc

    logger.info(
        "[EMAIL ADAPTER] Delivered id=%s to=%s subject=%r via=%s body=%r",
        msg_id,
        recipient,
        resolved_subject,
        transport,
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
    transports: list[str] = []

    if not _is_synthetic_bulk_recipient(recipient):
        if recipient.startswith("tg:") or recipient.startswith("telegram:"):
            chat_id = recipient.split(":", 1)[1]
            if _send_telegram_message(
                f"[DispatchIQ SMS -> {recipient}]\n{rendered_content}", chat_id=chat_id
            ):
                transports.append("telegram")
        elif settings.telegram_mirror_sms and _send_telegram_message(
            f"[DispatchIQ SMS -> {recipient}]\n{rendered_content}"
        ):
            transports.append("telegram")

    logger.info(
        "[SMS GATEWAY] Delivered id=%s to=%s via=%s body=%r",
        msg_id,
        recipient,
        ",".join(transports) if transports else "mock",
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
    resolved_title = title or "DispatchIQ Notification"
    transports: list[str] = []

    if not _is_synthetic_bulk_recipient(recipient):
        # ntfy.sh delivery (either explicit `ntfy:<topic>` recipient or default topic)
        ntfy_topic = (
            recipient.split(":", 1)[1]
            if recipient.startswith("ntfy:")
            else settings.ntfy_default_topic
        )
        if _send_ntfy_message(ntfy_topic, resolved_title, rendered_content):
            transports.append(f"ntfy:{ntfy_topic}")

        # Telegram delivery (explicit `tg:<chat_id>` or mirrored mobile alert)
        if recipient.startswith("tg:") or recipient.startswith("telegram:"):
            chat_id = recipient.split(":", 1)[1]
            if _send_telegram_message(
                f"[DispatchIQ PUSH] {resolved_title}\n{rendered_content}",
                chat_id=chat_id,
            ):
                transports.append("telegram")
        elif settings.telegram_mirror_push and _send_telegram_message(
            f"[DispatchIQ PUSH] {resolved_title}\n{rendered_content}"
        ):
            transports.append("telegram")

    logger.info(
        "[PUSH SERVICE] Delivered id=%s device=%s via=%s title=%r body=%r",
        msg_id,
        recipient,
        ",".join(transports) if transports else "mock",
        resolved_title,
        rendered_content[:140],
    )
    return msg_id
