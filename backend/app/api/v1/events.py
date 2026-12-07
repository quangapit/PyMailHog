from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from app.api.deps import require_viewer
from app.models.user import User
from app.realtime.events import bus

router = APIRouter(tags=["events"])


@router.get("/events", response_class=StreamingResponse)
async def events(request: Request, _: User = Depends(require_viewer)) -> StreamingResponse:
    """Server-Sent Events stream of realtime email/SMTP/relay events."""

    async def generate():
        async with bus.subscribe() as queue:
            yield ": connected\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                yield bus.format_sse(event)

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
