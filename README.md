# DispatchIQ — Distributed Event-Driven Notification Engine

[![Python 3.12+](https://img.shields.io/badge/Python-3.12+-3776AB?logo=python&logoColor=white)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Celery](https://img.shields.io/badge/Celery-Distributed_Workers-37814A?logo=celery&logoColor=white)](https://docs.celeryq.dev)
[![Redis](https://img.shields.io/badge/Redis-Broker-DC382D?logo=redis&logoColor=white)](https://redis.io)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://postgresql.org)
[![React](https://img.shields.io/badge/React-18+-61DAFB?logo=react&logoColor=black)](https://react.dev)

**DispatchIQ** is an asynchronous, fault-tolerant notification platform built to decouple time-critical transactional alerts (OTPs, transaction receipts) and bulk notifications from core application threads.

> **Academic Project:** B.Tech CSE (5th Semester) — Minor Project I  
> **Institution:** Shri Shankaracharya Technical Campus, Bhilai

---

## System Architecture

```mermaid
flowchart LR
    Client[Client / Simulator UI] -->|POST /api/v1/notifications| API[FastAPI REST API]
    API -->|1. Check Idempotency & Persist| DB[(PostgreSQL)]
    API -->|2. Enqueue Job| Broker[(Redis Broker)]
    API -.->|202 Accepted| Client
    Broker -->|3. Consume Task| Worker[Celery Workers]
    Worker -->|4. Dispatch| Providers{Delivery Channels}
    Providers --> Email[Email Adapter]
    Providers --> SMS[SMS Gateway]
    Providers --> Push[Push Service]
    Worker -.->|Failure: Exp. Backoff Retry| Broker
    Worker -->|5. Update Delivery Status| DB
    Dashboard[React Admin Dashboard] -->|Poll Metrics & Logs| API
```

---

## Quick Start (One Command)

Make sure **Docker Desktop** (or Docker Engine + Compose) is running, then run from the repository root:

```bash
docker-compose up --build
```

> **Note:** No manual `.env` file is required — `docker-compose.yml` includes sensible defaults out of the box. To customize ports or credentials, copy `.env.example` to `.env` and adjust values.

Once all 5 containers (`postgres`, `redis`, `backend`, `celery_worker`, `frontend`) are healthy:

- **Admin Dashboard UI:** [http://localhost:3000](http://localhost:3000)
- **FastAPI Interactive Docs (Swagger):** [http://localhost:8000/docs](http://localhost:8000/docs)
- **Mailpit Email Inbox (Live Received Emails):** [http://localhost:8025](http://localhost:8025)
- **Health Check:** [http://localhost:8000/health](http://localhost:8000/health)

On first startup, DispatchIQ automatically runs Alembic migrations and seeds **4 templates** (`otp_verification`, `payment_receipt`, `security_alert`, `promo_blast`) and **30 historical notifications** across mixed statuses.

---

## Live Showcase Guide (`/simulator`)

1. **Idempotency Guard:** Open **Live Demo Simulator** → click **Send Notification**, then immediately click **Send Duplicate Request** with the same `idempotency_key`. PostgreSQL blocks the duplicate and FastAPI returns `200 OK` with `"duplicate_prevented": true`.
2. **Non-Blocking Bulk Ingestion:** Click **Burst 50 Notifications** to observe `202 Accepted` in milliseconds while Celery workers drain the Redis queue asynchronously.
3. **Fault Tolerance & Exponential Backoff:** Flip **SMS Gateway** to **Simulated Outage**, send an OTP SMS, and watch it transition `QUEUED → PROCESSING → RETRYING` (`2s → 4s → 8s` backoff). Flip **SMS Gateway** back to **Healthy** to watch the next retry recover and mark the notification `DELIVERED`.
4. **Dead-Letter Inspector (`/queue`):** Inspect full JSONB payloads, error traces, and manually re-drive `FAILED` notifications with **Retry Now**.

---

## Optional: Real Email (Gmail) & Mobile Alerts (`ntfy.sh` + Telegram)

Out of the box, DispatchIQ delivers emails to the local **Mailpit** inbox (`http://localhost:8025`). To send notifications to **real devices**, copy `.env.example` to `.env` and fill in any of the following:

- **Gmail SMTP:** Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USE_TLS=true`, `SMTP_USER`, `SMTP_PASSWORD` (Google App Password), and `SMTP_FROM`.
- **ntfy.sh Mobile Push:** Install the **ntfy** app on Android/iOS, subscribe to a unique topic (e.g. `dispatchiq-demo-123`), and set `NTFY_DEFAULT_TOPIC=dispatchiq-demo-123` (or send a `PUSH` notification to `ntfy:dispatchiq-demo-123`).
- **Telegram Bot Mobile Alerts:** Create a bot via `@BotFather`, get your chat ID (via `@userinfobot` or `getUpdates`), and set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.

Then restart `celery_worker` with `docker-compose up -d celery_worker`. *(Synthetic load-test recipients from **Burst 50** such as `@example.com`, `fcm-device-*`, and `+91980001*` are automatically skipped on external relays so bursts never bounce or spam your phone.)*
