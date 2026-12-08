import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models import NotificationChannel, NotificationStatus
from app.utils import extract_template_variables


class NotificationCreate(BaseModel):
    idempotency_key: str = Field(..., min_length=1, max_length=255)
    channel: NotificationChannel
    recipient: str = Field(..., min_length=1, max_length=255)
    template_id: uuid.UUID | None = None
    variables: dict[str, Any] = Field(default_factory=dict)
    message: str | None = None
    subject: str | None = None
    max_retries: int = Field(default=3, ge=0, le=10)

    @model_validator(mode="after")
    def validate_content_source(self) -> "NotificationCreate":
        if self.template_id is None and (not self.message or not self.message.strip()):
            raise ValueError("Either template_id or a non-empty message must be provided.")
        return self


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    idempotency_key: str
    channel: NotificationChannel
    recipient: str
    template_id: uuid.UUID | None
    payload: dict[str, Any]
    rendered_content: str
    status: NotificationStatus
    retry_count: int
    max_retries: int
    error_log: str | None
    created_at: datetime
    updated_at: datetime


class NotificationDispatchResponse(NotificationOut):
    duplicate_prevented: bool = False


class BulkNotificationRequest(BaseModel):
    notifications: list[NotificationCreate] = Field(..., min_length=1, max_length=100)


class BulkNotificationResponse(BaseModel):
    total_received: int
    queued_count: int
    duplicates_prevented: int
    results: list[NotificationDispatchResponse]


class PaginatedNotifications(BaseModel):
    items: list[NotificationOut]
    total: int
    page: int
    page_size: int
    total_pages: int


class TemplateBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    channel: NotificationChannel
    subject: str | None = Field(default=None, max_length=255)
    body: str = Field(..., min_length=1)


class TemplateCreate(TemplateBase):
    pass


class TemplateUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    channel: NotificationChannel | None = None
    subject: str | None = Field(default=None, max_length=255)
    body: str | None = Field(default=None, min_length=1)


class TemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    channel: NotificationChannel
    subject: str | None
    body: str
    created_at: datetime
    variables: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def populate_variables(self) -> "TemplateOut":
        vars_subject = extract_template_variables(self.subject)
        vars_body = extract_template_variables(self.body)
        merged: list[str] = []
        for var in [*vars_subject, *vars_body]:
            if var not in merged:
                merged.append(var)
        self.variables = merged
        return self


class ProviderConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    channel: NotificationChannel
    is_outage: bool
    failure_rate: float
    artificial_latency_ms: int
    updated_at: datetime


class ChaosToggleRequest(BaseModel):
    channel: NotificationChannel
    is_outage: bool | None = None
    failure_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    artificial_latency_ms: int | None = Field(default=None, ge=0, le=30000)


class ChannelBreakdownItem(BaseModel):
    channel: NotificationChannel
    queued: int
    processing: int
    delivered: int
    retrying: int
    failed: int
    total: int


class TimeSeriesPoint(BaseModel):
    timestamp: str
    total: int
    delivered: int
    retrying: int
    failed: int
    queued: int


class StatsResponse(BaseModel):
    total_sent: int
    delivered_count: int
    queued_count: int
    processing_count: int
    retrying_count: int
    active_queue_count: int
    failed_count: int
    delivery_success_rate: float
    channel_breakdown: list[ChannelBreakdownItem]
    time_series: list[TimeSeriesPoint]
    recent_activity: list[NotificationOut]
