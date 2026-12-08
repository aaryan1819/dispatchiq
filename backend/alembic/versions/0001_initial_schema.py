"""Initial schema for DispatchIQ

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-08

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

channel_enum = postgresql.ENUM(
    "EMAIL", "SMS", "PUSH", name="notification_channel", create_type=False
)
status_enum = postgresql.ENUM(
    "QUEUED",
    "PROCESSING",
    "DELIVERED",
    "RETRYING",
    "FAILED",
    name="notification_status",
    create_type=False,
)


def upgrade() -> None:
    bind = op.get_bind()
    postgresql.ENUM("EMAIL", "SMS", "PUSH", name="notification_channel").create(
        bind, checkfirst=True
    )
    postgresql.ENUM(
        "QUEUED",
        "PROCESSING",
        "DELIVERED",
        "RETRYING",
        "FAILED",
        name="notification_status",
    ).create(bind, checkfirst=True)

    op.create_table(
        "templates",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("channel", channel_enum, nullable=False),
        sa.Column("subject", sa.String(length=255), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("name", name="uq_templates_name"),
    )
    op.create_index("ix_templates_name", "templates", ["name"], unique=True)

    op.create_table(
        "notifications",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column("channel", channel_enum, nullable=False),
        sa.Column("recipient", sa.String(length=255), nullable=False),
        sa.Column("template_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "payload",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("rendered_content", sa.Text(), nullable=False),
        sa.Column(
            "status",
            status_enum,
            nullable=False,
            server_default=sa.text("'QUEUED'"),
        ),
        sa.Column("retry_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("max_retries", sa.Integer(), nullable=False, server_default=sa.text("3")),
        sa.Column("error_log", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["template_id"],
            ["templates.id"],
            name="fk_notifications_template_id",
            ondelete="SET NULL",
        ),
        sa.UniqueConstraint("idempotency_key", name="uq_notifications_idempotency_key"),
    )
    op.create_index(
        "ix_notifications_idempotency_key",
        "notifications",
        ["idempotency_key"],
        unique=True,
    )
    op.create_index("ix_notifications_channel", "notifications", ["channel"], unique=False)
    op.create_index("ix_notifications_status", "notifications", ["status"], unique=False)
    op.create_index(
        "ix_notifications_status_channel",
        "notifications",
        ["status", "channel"],
        unique=False,
    )
    op.create_index(
        "ix_notifications_created_at", "notifications", ["created_at"], unique=False
    )
    op.create_index(
        "ix_notifications_updated_at", "notifications", ["updated_at"], unique=False
    )

    op.create_table(
        "provider_configs",
        sa.Column("channel", channel_enum, primary_key=True, nullable=False),
        sa.Column("is_outage", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("failure_rate", sa.Float(), nullable=False, server_default=sa.text("0.0")),
        sa.Column(
            "artificial_latency_ms",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("provider_configs")
    op.drop_index("ix_notifications_updated_at", table_name="notifications")
    op.drop_index("ix_notifications_created_at", table_name="notifications")
    op.drop_index("ix_notifications_status_channel", table_name="notifications")
    op.drop_index("ix_notifications_status", table_name="notifications")
    op.drop_index("ix_notifications_channel", table_name="notifications")
    op.drop_index("ix_notifications_idempotency_key", table_name="notifications")
    op.drop_table("notifications")
    op.drop_index("ix_templates_name", table_name="templates")
    op.drop_table("templates")

    bind = op.get_bind()
    postgresql.ENUM(name="notification_status").drop(bind, checkfirst=True)
    postgresql.ENUM(name="notification_channel").drop(bind, checkfirst=True)
