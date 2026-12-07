from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone

from app.core.config import settings
from app.core.logging import get_logger
from app.storage.base import StorageProvider

log = get_logger(__name__)


async def run_retention_once(storage: StorageProvider) -> int:
    if settings.retention_days <= 0:
        return 0
    cutoff = datetime.now(timezone.utc) - timedelta(days=settings.retention_days)
    deleted = await storage.cleanup(cutoff)
    if deleted:
        log.info("Retention removed %d message(s) older than %s", deleted, cutoff.isoformat())
    return deleted


async def retention_loop(storage: StorageProvider, interval_seconds: int = 3600) -> None:
    """Background loop enforcing the retention policy."""
    while True:
        try:
            await run_retention_once(storage)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - keep the worker alive
            log.error("Retention worker error: %s", exc)
        await asyncio.sleep(interval_seconds)
