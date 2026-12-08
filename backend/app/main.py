import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from redis import asyncio as aioredis
from sqlalchemy import text

from app.api.routes import chaos, notifications, stats, templates
from app.config import get_settings
from app.database import AsyncSessionLocal
from app.seed import seed_database

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("dispatchiq.api")

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.auto_seed:
        try:
            async with AsyncSessionLocal() as db:
                await seed_database(db)
        except Exception as exc:
            logger.warning("Startup seed skipped or failed: %s", exc)
    yield


app = FastAPI(
    title="DispatchIQ API",
    description="Distributed Event-Driven Notification Engine",
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_router = APIRouter(prefix=settings.api_v1_prefix)
api_router.include_router(notifications.router)
api_router.include_router(templates.router)
api_router.include_router(stats.router)
api_router.include_router(chaos.router)
app.include_router(api_router)


@app.get("/health", tags=["System"])
async def healthcheck():
    db_ok = False
    redis_ok = False

    try:
        async with AsyncSessionLocal() as db:
            await db.execute(text("SELECT 1"))
            db_ok = True
    except Exception as exc:
        logger.error("Database healthcheck failed: %s", exc)

    try:
        redis_client = aioredis.from_url(settings.redis_url, socket_connect_timeout=2)
        pong = await redis_client.ping()
        await redis_client.aclose()
        redis_ok = bool(pong)
    except Exception as exc:
        logger.error("Redis healthcheck failed: %s", exc)

    healthy = db_ok and redis_ok
    return {
        "status": "healthy" if healthy else "degraded",
        "database": "up" if db_ok else "down",
        "redis": "up" if redis_ok else "down",
    }
