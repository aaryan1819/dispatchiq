import uuid

import pytest
from pydantic import ValidationError

from app.models import NotificationChannel
from app.schemas import BulkNotificationRequest, NotificationCreate, TemplateOut
from app.utils import extract_template_variables, render_template_text


def test_extract_and_render_template_variables():
    text = "Hello {{name}}, your OTP is {{otp}} (valid {{minutes}}m). Hi {{name}}!"
    vars_found = extract_template_variables(text)
    assert vars_found == ["name", "otp", "minutes"]

    rendered = render_template_text(
        text, {"name": "Aarav", "otp": "912044", "minutes": 5}
    )
    assert rendered == "Hello Aarav, your OTP is 912044 (valid 5m). Hi Aarav!"


def test_render_leaves_missing_variables_intact():
    text = "Code: {{otp}} for {{user}}"
    assert render_template_text(text, {"otp": "123456"}) == "Code: 123456 for {{user}}"


def test_notification_create_requires_template_or_message():
    with pytest.raises(ValidationError):
        NotificationCreate(
            idempotency_key="key-1",
            channel=NotificationChannel.EMAIL,
            recipient="user@example.com",
        )

    valid_msg = NotificationCreate(
        idempotency_key="key-2",
        channel=NotificationChannel.SMS,
        recipient="+919999999999",
        message="Test alert",
    )
    assert valid_msg.max_retries == 3

    valid_tmpl = NotificationCreate(
        idempotency_key="key-3",
        channel=NotificationChannel.PUSH,
        recipient="device-1",
        template_id=uuid.uuid4(),
        variables={"title": "Hello"},
    )
    assert valid_tmpl.template_id is not None


def test_bulk_limit_100():
    items = [
        NotificationCreate(
            idempotency_key=f"k-{i}",
            channel=NotificationChannel.EMAIL,
            recipient=f"u{i}@example.com",
            message="Hi",
        )
        for i in range(101)
    ]
    with pytest.raises(ValidationError):
        BulkNotificationRequest(notifications=items)


def test_template_out_populates_variables():
    from datetime import datetime, timezone

    out = TemplateOut(
        id=uuid.uuid4(),
        name="otp",
        channel=NotificationChannel.EMAIL,
        subject="Code for {{name}}",
        body="OTP: {{otp}}",
        created_at=datetime.now(timezone.utc),
    )
    assert out.variables == ["name", "otp"]
