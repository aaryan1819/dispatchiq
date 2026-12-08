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
