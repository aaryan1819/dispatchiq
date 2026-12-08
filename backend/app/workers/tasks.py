import logging
import uuid
from datetime import datetime, timezone

from celery import Task

from app.database import SyncSessionLocal
from app.models import (
    Notification,
    NotificationChannel,
    NotificationStatus,
    ProviderConfig,
)
from app.workers.celery_app import celery_app
from app.workers.providers import (
    ProviderDeliveryError,
    send_email,
    send_push,
    send_sms,
)

logger = logging.getLogger("dispatchiq.worker")


def _append_error_line(existing: str | None, line: str) -> str:
    return f"{existing}\n{line}" if existing else line


def _dispatch_to_provider(
    notification: Notification, config: ProviderConfig | None
) -> str:
    payload = notification.payload or {}
    subject = payload.get("subject")

    if notification.channel == NotificationChannel.EMAIL:
        return send_email(
            recipient=notification.recipient,
            subject=subject,
            rendered_content=notification.rendered_content,
            config=config,
        )
    if notification.channel == NotificationChannel.SMS:
        return send_sms(
            recipient=notification.recipient,
            rendered_content=notification.rendered_content,
            config=config,
        )
    if notification.channel == NotificationChannel.PUSH:
        return send_push(
            recipient=notification.recipient,
            title=subject,
            rendered_content=notification.rendered_content,
            config=config,
        )
    raise ProviderDeliveryError(f"Unsupported channel: {notification.channel}")


def _process_notification(task: Task, notification_id: str) -> dict:
    notif_uuid = uuid.UUID(notification_id)
    with SyncSessionLocal() as db:
        notification = db.get(Notification, notif_uuid)
        if notification is None:
            logger.warning("Notification %s not found; skipping task", notification_id)
            return {"status": "missing", "id": notification_id}

        if notification.status == NotificationStatus.DELIVERED:
            logger.info("Notification %s already DELIVERED; skipping", notification_id)
            return {"status": "already_delivered", "id": notification_id}

        notification.status = NotificationStatus.PROCESSING
        notification.updated_at = datetime.now(timezone.utc)
        db.commit()

        config = db.get(ProviderConfig, notification.channel)

        try:
            provider_msg_id = _dispatch_to_provider(notification, config)
            notification.status = NotificationStatus.DELIVERED
            notification.error_log = None
            notification.updated_at = datetime.now(timezone.utc)
            db.commit()
            return {
                "status": "DELIVERED",
                "id": notification_id,
                "provider_message_id": provider_msg_id,
            }
        except Exception as exc:
            now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            if notification.retry_count < notification.max_retries:
                next_retry = notification.retry_count + 1
                backoff_seconds = 2 ** next_retry  # 2s -> 4s -> 8s
                notification.retry_count = next_retry
                notification.status = NotificationStatus.RETRYING
                notification.error_log = _append_error_line(
                    notification.error_log,
                    f"[{now_iso}] Retry {next_retry}/{notification.max_retries} scheduled "
                    f"in {backoff_seconds}s | Error: {exc}",
                )
                notification.updated_at = datetime.now(timezone.utc)
                db.commit()
                logger.warning(
                    "Notification %s failed (%s). Retrying %d/%d in %ds.",
                    notification_id,
                    exc,
                    next_retry,
                    notification.max_retries,
                    backoff_seconds,
                )
                raise task.retry(exc=exc, countdown=backoff_seconds)

            notification.status = NotificationStatus.FAILED
            notification.error_log = _append_error_line(
                notification.error_log,
                f"[{now_iso}] Max retries ({notification.max_retries}) exhausted. "
                f"Moved to Dead-Letter (FAILED) | Final error: {exc}",
            )
            notification.updated_at = datetime.now(timezone.utc)
            db.commit()
            logger.error(
                "Notification %s moved to FAILED (Dead-Letter) after %d retries: %s",
                notification_id,
                notification.max_retries,
                exc,
            )
            return {"status": "FAILED", "id": notification_id, "error": str(exc)}


@celery_app.task(
    bind=True,
    name="app.workers.tasks.dispatch_email_task",
    max_retries=15,
    acks_late=True,
)
def dispatch_email_task(self: Task, notification_id: str) -> dict:
    return _process_notification(self, notification_id)


@celery_app.task(
    bind=True,
    name="app.workers.tasks.dispatch_sms_task",
    max_retries=15,
    acks_late=True,
)
def dispatch_sms_task(self: Task, notification_id: str) -> dict:
    return _process_notification(self, notification_id)


@celery_app.task(
    bind=True,
    name="app.workers.tasks.dispatch_push_task",
    max_retries=15,
    acks_late=True,
)
def dispatch_push_task(self: Task, notification_id: str) -> dict:
    return _process_notification(self, notification_id)


CHANNEL_TASK_MAP = {
    NotificationChannel.EMAIL: dispatch_email_task,
    NotificationChannel.SMS: dispatch_sms_task,
    NotificationChannel.PUSH: dispatch_push_task,
}


def enqueue_notification_task(
    notification_id: uuid.UUID | str, channel: NotificationChannel
) -> None:
    """Enqueue a notification dispatch task on the dedicated channel task."""
    task_fn = CHANNEL_TASK_MAP[channel]
    task_fn.delay(str(notification_id))
