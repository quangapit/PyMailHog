from __future__ import annotations

from datetime import datetime, timezone

from app.core.config import settings
from app.core.logging import get_logger
from app.realtime.events import EventType, bus
from app.schemas.message import MessageSummary
from app.services.mime import ParsedEmail, new_message_id, parse_email
from app.storage.base import MessageQuery, MessageRecord, StorageProvider

log = get_logger(__name__)


def record_from_parsed(parsed: ParsedEmail, hostname: str) -> MessageRecord:
    now = datetime.now(timezone.utc)
    return MessageRecord(
        id=new_message_id(hostname),
        message_id=parsed.message_id,
        from_addr=parsed.from_addr,
        from_name=parsed.from_name,
        to_addrs=parsed.to_addrs,
        cc=parsed.cc,
        bcc=parsed.bcc,
        reply_to=parsed.reply_to,
        subject=parsed.subject,
        date=parsed.date,
        size=parsed.size,
        raw="",
        headers=parsed.headers,
        text=parsed.text,
        html=parsed.html,
        content_type=parsed.content_type,
        is_read=False,
        is_error=parsed.parse_error,
        is_forwarded=False,
        has_attachments=parsed.has_attachments,
        attachments=parsed.attachments,
        created_at=now,
        updated_at=now,
    )


async def store_incoming(
    raw: bytes,
    *,
    envelope_from: str,
    envelope_to: list[str],
    storage: StorageProvider,
    hostname: str | None = None,
) -> MessageRecord:
    """Parse and persist an incoming SMTP message, then publish realtime events."""
    hostname = hostname or settings.hostname
    parsed = parse_email(
        raw, envelope_from=envelope_from, envelope_to=envelope_to, hostname=hostname
    )
    record = record_from_parsed(parsed, hostname)
    # Keep the exact bytes as text so the Raw tab and downloads are faithful.
    record.raw = raw.decode("utf-8", errors="replace")
    await storage.store(record)
    log.info("Stored message %s from=%s to=%s", record.id, record.from_addr, record.to_addrs)
    await bus.publish(EventType.EMAIL_RECEIVED, MessageSummary.from_record(record).model_dump(mode="json"))
    return record


async def get_message(storage: StorageProvider, message_id: str) -> MessageRecord | None:
    return await storage.get(message_id)


async def list_messages(
    storage: StorageProvider, query: MessageQuery
) -> tuple[list[MessageRecord], int]:
    return await storage.query(query)


async def delete_message(storage: StorageProvider, message_id: str) -> bool:
    deleted = await storage.delete_one(message_id)
    if deleted:
        await bus.publish(EventType.EMAIL_DELETED, {"id": message_id})
    return deleted


async def delete_all_messages(storage: StorageProvider) -> int:
    count = await storage.delete_all()
    if count:
        await bus.publish(EventType.EMAIL_DELETED, {"id": "*", "count": count})
    return count


async def update_message(storage: StorageProvider, message_id: str, fields: dict) -> bool:
    updated = await storage.update(message_id, fields)
    if updated:
        await bus.publish(EventType.EMAIL_UPDATED, {"id": message_id, **fields})
    return updated
