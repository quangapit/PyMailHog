from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import _load_user, require_viewer
from app.db.session import get_session
from app.models.user import User
from app.realtime.events import bus
from app.repositories.relay_repo import RelayRepository
from app.schemas.message import MessageSummary
from app.schemas.relay import RelayConfigOut
from app.storage import get_storage
from app.storage.base import MessageQuery

router = APIRouter(tags=["mailhog-compat"])


async def _compat_page(start: int, limit: int) -> dict:
    limit = min(max(limit, 1), 250)
    records, total = await get_storage().query(
        MessageQuery(start=max(start, 0), limit=limit, sort="date_desc")
    )
    items = [MessageSummary.from_record(r).model_dump(mode="json") for r in records]
    return {"total": total, "count": len(items), "start": start, "items": items}


@router.get("/messages")
async def messages(
    start: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=250),
    _: User = Depends(require_viewer),
) -> dict:
    return await _compat_page(start, limit)


@router.get("/search")
async def search(
    kind: str = Query(..., pattern="^(from|to|containing)$"),
    query: str = Query(..., min_length=1),
    start: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=250),
    _: User = Depends(require_viewer),
) -> dict:
    records, total = await get_storage().search(kind, query, start, limit)
    items = [MessageSummary.from_record(r).model_dump(mode="json") for r in records]
    return {"total": total, "count": len(items), "start": start, "items": items}


@router.get("/outgoing-smtp", response_model=list[RelayConfigOut])
async def outgoing_smtp(
    _: User = Depends(require_viewer), session: AsyncSession = Depends(get_session)
) -> list[RelayConfigOut]:
    relays = await RelayRepository(session).list()
    return [
        RelayConfigOut(
            id=r.id,
            name=r.name,
            host=r.host,
            port=r.port,
            username=r.username,
            encryption=r.encryption,
            provider=r.provider,
            sender=r.sender,
            timeout=r.timeout,
            is_default=r.is_default,
            has_password=bool(r.password_enc),
            has_api_key=bool(getattr(r, "api_key_enc", "")),
            created_at=r.created_at,
        )
        for r in relays
    ]


@router.websocket("/websocket")
async def websocket_endpoint(websocket: WebSocket) -> None:
    token = websocket.query_params.get("token") or ""
    try:
        await _load_user(token)
    except HTTPException:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await websocket.accept()
    recv = asyncio.create_task(websocket.receive_text())
    try:
        async with bus.subscribe() as queue:
            while True:
                send = asyncio.create_task(queue.get())
                done, _pending = await asyncio.wait(
                    {send, recv}, return_when=asyncio.FIRST_COMPLETED
                )
                if recv in done:
                    recv.result()  # raises WebSocketDisconnect when the client closes
                    recv = asyncio.create_task(websocket.receive_text())
                if send in done:
                    await websocket.send_json(send.result())
                else:
                    send.cancel()
    except (WebSocketDisconnect, RuntimeError):
        return
    finally:
        recv.cancel()
