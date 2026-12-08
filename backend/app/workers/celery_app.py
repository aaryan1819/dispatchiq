from celery import Celery

from app.config import get_settings

settings = get_settings()

celery_app = Celery(
    "dispatchiq",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
    include=["app.workers.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_track_started=True,
    broker_connection_retry_on_startup=True,
    task_routes={
        "app.workers.tasks.dispatch_email_task": {"queue": "notifications"},
        "app.workers.tasks.dispatch_sms_task": {"queue": "notifications"},
        "app.workers.tasks.dispatch_push_task": {"queue": "notifications"},
    },
    task_default_queue="notifications",
)
