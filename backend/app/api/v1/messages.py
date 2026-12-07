from __future__ import annotations

import urllib.parse
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import client_ip, require_admin, require_viewer
from app.db.session import get_session
from app.models.relay_log import RelayLog
from app.models.user import User
from app.repositories.relay_repo import RelayRepository
from app.schemas.common import OkResponse, Page
from app.schemas.message import (
    BulkDeleteRequest,
    MessageDetail,
    MessageSummary,
    MessageUpdate,
)
from app.schemas.relay import ReleaseRequest, RelayResult
from app.services import message_service, relay_service
from app.services.audit_service import record_audit
from app.services.mime import extract_attachment, extract_part
from app.storage import get_storage
from app.storage.base import MessageQuery

router = APIRouter(prefix="/messages", tags=["messages"])


def _content_disposition(filename: str) -> str:
    ascii_name = filename.encode("ascii", errors="replace").decode("ascii").replace('"', "")
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{urllib.parse.quote(filename)}"


def _raw_bytes(record) -> bytes:
    return record.raw.encode("utf-8", errors="replace")


@router.get("", response_model=Page[MessageSummary])
async def list_messages(
    start: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    search: str | None = None,
    from_addr: str | None = Query(None, alias="from"),
    to_addr: str | None = Query(None, alias="to"),
    subject: str | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    has_attachment: bool | None = None,
    is_read: bool | None = None,
    is_error: bool | None = None,
    sort: str = Query("date_desc", pattern="^(date_desc|date_asc)$"),
    _: User = Depends(require_viewer),
) -> Page[MessageSummary]:
    query = MessageQuery(
        start=start,
        limit=limit,
        search=search,
        from_addr=from_addr,
        to_addr=to_addr,
        subject=subject,
        since=since,
        until=until,
        has_attachment=has_attachment,
        is_read=is_read,
        is_error=is_error,
        sort=sort,  # type: ignore[arg-type]
    )
    records, total = await message_service.list_messages(get_storage(), query)
    return Page[MessageSummary].build(
        [MessageSummary.from_record(r) for r in records], total, start, limit
    )


@router.delete("", response_model=OkResponse)
async def delete_all(
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> OkResponse:
    deleted = await message_service.delete_all_messages(get_storage())
    await record_audit(
        session,
        user=user,
        action="messages.delete_all",
        resource="message",
        detail={"deleted": deleted},
        ip_address=client_ip(request),
    )
    return OkResponse(detail=f"Deleted {deleted} message(s)")


@router.post("/bulk-delete", response_model=OkResponse)
async def bulk_delete(
    body: BulkDeleteRequest,
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> OkResponse:
    storage = get_storage()
    deleted = 0
    for message_id in body.ids:
        if await message_service.delete_message(storage, message_id):
            deleted += 1
    await record_audit(
        session,
        user=user,
        action="messages.bulk_delete",
        resource="message",
        detail={"deleted": deleted},
        ip_address=client_ip(request),
    )
    return OkResponse(detail=f"Deleted {deleted} message(s)")


@router.get("/{message_id}", response_model=MessageDetail)
async def get_message(message_id: str, _: User = Depends(require_viewer)) -> MessageDetail:
    record = await message_service.get_message(get_storage(), message_id)
    if not record:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    return MessageDetail.from_record(record)


@router.patch("/{message_id}", response_model=MessageDetail)
async def update_message(
    message_id: str,
    body: MessageUpdate,
    _: User = Depends(require_viewer),
) -> MessageDetail:
    fields = body.model_dump(exclude_none=True)
    if fields and not await message_service.update_message(get_storage(), message_id, fields):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    record = await message_service.get_message(get_storage(), message_id)
    if not record:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    return MessageDetail.from_record(record)


@router.delete("/{message_id}", response_model=OkResponse)
async def delete_one(
    message_id: str,
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> OkResponse:
    if not await message_service.delete_message(get_storage(), message_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    await record_audit(
        session,
        user=user,
        action="messages.delete",
        resource="message",
        detail={"id": message_id},
        ip_address=client_ip(request),
    )
    return OkResponse(detail="Message deleted")


@router.get("/{message_id}/source", response_class=PlainTextResponse)
async def get_source(message_id: str, _: User = Depends(require_viewer)) -> PlainTextResponse:
    record = await message_service.get_message(get_storage(), message_id)
    if not record:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    return PlainTextResponse(record.raw, media_type="text/plain; charset=utf-8")


@router.get("/{message_id}/download")
async def download(message_id: str, _: User = Depends(require_viewer)) -> Response:
    record = await message_service.get_message(get_storage(), message_id)
    if not record:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    return Response(
        content=_raw_bytes(record),
        media_type="message/rfc822",
        headers={"Content-Disposition": _content_disposition(f"{message_id}.eml")},
    )


@router.get("/{message_id}/attachments/{index}")
async def download_attachment(
    message_id: str, index: int, _: User = Depends(require_viewer)
) -> Response:
    record = await message_service.get_message(get_storage(), message_id)
    if not record:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    found = extract_attachment(_raw_bytes(record), index)
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Attachment not found")
    filename, content_type, data = found
    return Response(
        content=data,
        media_type=content_type,
        headers={
            "Content-Disposition": _content_disposition(filename),
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{message_id}/mime/part/{index}/download")
async def download_part(
    message_id: str, index: int, _: User = Depends(require_viewer)
) -> Response:
    record = await message_service.get_message(get_storage(), message_id)
    if not record:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    found = extract_part(_raw_bytes(record), index)
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "MIME part not found")
    content_type, data = found
    return Response(content=data, media_type=content_type)


@router.post("/{message_id}/release", response_model=RelayResult)
async def release(
    message_id: str,
    body: ReleaseRequest,
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> RelayResult:
    storage = get_storage()
    record = await message_service.get_message(storage, message_id)
    if not record:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")

    repo = RelayRepository(session)
    relay = await repo.get(body.relay_id) if body.relay_id else await repo.get_default()
    if not relay:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No relay configured")

    recipient = body.to or (record.to_addrs[0] if record.to_addrs else "")
    if not recipient:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No recipient address available")

    result = await relay_service.relay_message(
        storage=storage, relay=relay, message_id=message_id, recipient=recipient
    )
    session.add(
        RelayLog(
            message_id=message_id,
            relay_name=relay.name,
            recipient=recipient,
            success=result.ok,
            detail=result.detail[:500],
            attempts=result.attempts,
        )
    )
    await session.commit()
    await record_audit(
        session,
        user=user,
        action="messages.release",
        resource="message",
        detail={"id": message_id, "to": recipient, "ok": result.ok},
        ip_address=client_ip(request),
    )
    return result
