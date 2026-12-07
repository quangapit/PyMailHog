from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.schemas.stats import DashboardStats, StatusItem, TimeseriesPoint, TimeseriesResponse
from app.smtp.state import smtp_state
from app.storage.base import MessageQuery, StorageProvider


async def service_status(session: AsyncSession) -> list[StatusItem]:
    items: list[StatusItem] = [
        StatusItem(name="api", status="up", detail="FastAPI responding"),
        StatusItem(
            name="smtp",
            status="up" if smtp_state.running else "down",
            detail=f"{smtp_state.host}:{smtp_state.port}" if smtp_state.running else "stopped",
        ),
    ]

    try:
        await session.execute(text("SELECT 1"))
        items.append(StatusItem(name="database", status="up", detail="connection ok"))
    except Exception as exc:  # noqa: BLE001
        items.append(StatusItem(name="database", status="down", detail=str(exc)[:120]))

    if settings.redis_url:
        try:
            import redis.asyncio as aioredis

            client = aioredis.from_url(settings.redis_url)
            try:
                await client.ping()
                items.append(StatusItem(name="redis", status="up", detail="ping ok"))
            finally:
                await client.close()
        except Exception as exc:  # noqa: BLE001
            items.append(StatusItem(name="redis", status="down", detail=str(exc)[:120]))
    else:
        items.append(StatusItem(name="redis", status="disabled", detail="not configured"))

    return items


async def dashboard(storage: StorageProvider, session: AsyncSession) -> DashboardStats:
    stats = await storage.stats()
    services = await service_status(session)
    return DashboardStats(
        total=stats.total,
        today=stats.today,
        unread=stats.unread,
        read=stats.read,
        errors=stats.errors,
        forwarded=stats.forwarded,
        with_attachments=stats.with_attachments,
        services=services,
    )


def _bucket_key(dt: datetime, granularity: str) -> str:
    dt = dt.astimezone(timezone.utc)
    if granularity == "hour":
        return dt.strftime("%Y-%m-%dT%H:00")
    if granularity == "month":
        return dt.strftime("%Y-%m")
    return dt.strftime("%Y-%m-%d")


async def timeseries(
    storage: StorageProvider, granularity: str = "day", points: int = 7
) -> TimeseriesResponse:
    now = datetime.now(timezone.utc)
    if granularity == "hour":
        points = min(max(points, 1), 48)
        start = now - timedelta(hours=points - 1)
        start = start.replace(minute=0, second=0, microsecond=0)
        step = timedelta(hours=1)
    elif granularity == "month":
        points = min(max(points, 1), 24)
        start = (now.replace(day=1) - timedelta(days=31 * (points - 1))).replace(
            day=1, hour=0, minute=0, second=0, microsecond=0
        )
        step = None  # month steps handled below
    else:
        points = min(max(points, 1), 90)
        start = (now - timedelta(days=points - 1)).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        step = timedelta(days=1)

    records, _ = await storage.query(
        MessageQuery(start=0, limit=5000, since=start, sort="date_asc")
    )
    counts = Counter(_bucket_key(r.created_at, granularity) for r in records)

    buckets: list[str] = []
    if granularity == "month":
        year, month = start.year, start.month
        for _ in range(points):
            buckets.append(f"{year:04d}-{month:02d}")
            month += 1
            if month > 12:
                month = 1
                year += 1
    else:
        cursor = start
        for _ in range(points):
            buckets.append(_bucket_key(cursor, granularity))
            cursor = cursor + step

    return TimeseriesResponse(
        granularity=granularity,
        points=[TimeseriesPoint(bucket=b, count=counts.get(b, 0)) for b in buckets],
    )
