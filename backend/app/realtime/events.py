from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, AsyncIterator

from app.core.logging import get_logger

log = get_logger(__name__)


class EventType:
    EMAIL_RECEIVED = "email.received"
    EMAIL_DELETED = "email.deleted"
    EMAIL_UPDATED = "email.updated"
    SMTP_CONNECTED = "smtp.connected"
    SMTP_DISCONNECTED = "smtp.disconnected"
    SMTP_ERROR = "smtp.error"
    RELAY_SUCCESS = "relay.success"
    RELAY_FAILED = "relay.failed"


class EventBus:
    """In-process fan-out for SSE / WebSocket subscribers.

    Each subscriber gets its own bounded queue; slow consumers drop events rather
    than blocking the SMTP ingestion path.
    """

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()

    @property
    def subscriber_count(self) -> int:
        return len(self._subscribers)

    @asynccontextmanager
    async def subscribe(self) -> AsyncIterator[asyncio.Queue[dict[str, Any]]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=256)
        self._subscribers.add(queue)
        try:
            yield queue
        finally:
            self._subscribers.discard(queue)

    async def publish(self, event_type: str, data: Any) -> None:
        payload = {
            "type": event_type,
            "data": data,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        for queue in list(self._subscribers):
            try:
                queue.put_nowait(payload)
            except asyncio.QueueFull:
                log.warning("Dropping realtime event for slow subscriber: %s", event_type)

    def format_sse(self, event: dict[str, Any]) -> str:
        return f"event: {event['type']}\ndata: {json.dumps(event, default=str)}\n\n"


bus = EventBus()
