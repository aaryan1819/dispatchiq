from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_name: str = "DispatchIQ"
    app_version: str = "1.0.0"
    api_v1_prefix: str = "/api/v1"
    debug: bool = False

    # PostgreSQL connections (async for FastAPI, sync for Celery & Alembic)
    database_url: str = (
        "postgresql+asyncpg://dispatchiq:dispatchiq@postgres:5432/dispatchiq"
    )
    sync_database_url: str = (
        "postgresql+psycopg2://dispatchiq:dispatchiq@postgres:5432/dispatchiq"
    )

    # Redis & Celery
    redis_url: str = "redis://redis:6379/0"
    celery_broker_url: str = "redis://redis:6379/0"
    celery_result_backend: str = "redis://redis:6379/1"

    # CORS
    cors_origins: str = "*"

    # Seed behavior
    auto_seed: bool = True

    # SMTP (Mailpit / Gmail / external SMTP relay)
    smtp_host: str = ""
    smtp_port: int = 1025
    smtp_use_tls: bool = False
    smtp_use_ssl: bool = False
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "noreply@dispatchiq.local"

    # Mobile Push via ntfy.sh
    ntfy_base_url: str = "https://ntfy.sh"
    ntfy_default_topic: str = ""

    # Mobile Alerts via Telegram Bot API
    telegram_bot_token: str = ""
    telegram_chat_id: str = ""
    telegram_mirror_sms: bool = True
    telegram_mirror_push: bool = True

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        if self.cors_origins.strip() == "*":
            return ["*"]
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
