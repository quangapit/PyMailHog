from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import String, cast, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.message import Message
from app.storage.base import (
    AttachmentMeta,
    MessageQuery,
    MessageRecord,
    StorageProvider,
    StorageStats,
)


def _naive_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt
    return dt.astimezone(timezone.utc).replace(tzinfo=None)


class SQLStorage(StorageProvider):
    """Message storage backed by the SQLAlchemy database (SQLite or PostgreSQL)."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = session_factory

    async def init(self) -> None:  # tables are created by the app/Alembic
        return None

    def _to_record(self, obj: Message) -> MessageRecord:
        return MessageRecord(
            id=obj.id,
            message_id=obj.message_id,
            from_addr=obj.from_addr,
            from_name=obj.from_name,
            to_addrs=list(obj.to_addrs or []),
            cc=list(obj.cc or []),
            bcc=list(obj.bcc or []),
            reply_to=obj.reply_to,
            subject=obj.subject,
            date=obj.date,
            size=obj.size,
            raw=obj.raw,
            headers=dict(obj.headers or {}),
            text=obj.text,
            html=obj.html,
            content_type=obj.content_type,
            is_read=obj.is_read,
            is_error=obj.is_error,
            is_forwarded=obj.is_forwarded,
            has_attachments=obj.has_attachments,
            attachments=[AttachmentMeta(**a) for a in (obj.attachments or [])],
            created_at=obj.created_at,
            updated_at=obj.updated_at,
        )

    async def store(self, record: MessageRecord) -> str:
        data = record.model_dump()
        data["attachments"] = [a.model_dump() for a in record.attachments]
        # SQLite stores datetimes without tz; normalise to naive UTC for portability.
        data["date"] = _naive_utc(record.date)
        data["created_at"] = _naive_utc(record.created_at)
        data["updated_at"] = _naive_utc(record.updated_at)
        async with self._session_factory() as session:
            session.add(Message(**data))
            await session.commit()
        return record.id

    async def get(self, message_id: str) -> MessageRecord | None:
        async with self._session_factory() as session:
            obj = await session.get(Message, message_id)
            return self._to_record(obj) if obj else None

    def _apply_filters(self, stmt, q: MessageQuery):
        if q.search:
            term = f"%{q.search}%"
            stmt = stmt.where(
                or_(
                    Message.subject.ilike(term),
                    Message.from_addr.ilike(term),
                    Message.raw.ilike(term),
                )
            )
        if q.from_addr:
            stmt = stmt.where(Message.from_addr.ilike(f"%{q.from_addr}%"))
        if q.to_addr:
            term = f"%{q.to_addr}%"
            stmt = stmt.where(
                or_(
                    Message.raw.ilike(term),
                    cast(Message.to_addrs, String).ilike(term),
                )
            )
        if q.subject:
            stmt = stmt.where(Message.subject.ilike(f"%{q.subject}%"))
        if q.since:
            stmt = stmt.where(Message.date >= _naive_utc(q.since))
        if q.until:
            stmt = stmt.where(Message.date <= _naive_utc(q.until))
        if q.has_attachment is not None:
            stmt = stmt.where(Message.has_attachments == q.has_attachment)
        if q.is_read is not None:
            stmt = stmt.where(Message.is_read == q.is_read)
        if q.is_error is not None:
            stmt = stmt.where(Message.is_error == q.is_error)
        return stmt

    async def query(self, q: MessageQuery) -> tuple[list[MessageRecord], int]:
        async with self._session_factory() as session:
            total = await session.scalar(
                self._apply_filters(select(func.count()).select_from(Message), q)
            )
            order = Message.date.asc() if q.sort == "date_asc" else Message.date.desc()
            stmt = (
                self._apply_filters(select(Message), q)
                .order_by(order)
                .offset(max(q.start, 0))
                .limit(max(1, min(q.limit, 500)))
            )
            rows = (await session.scalars(stmt)).all()
            return [self._to_record(r) for r in rows], int(total or 0)

    async def search(
        self, kind: str, query: str, start: int, limit: int
    ) -> tuple[list[MessageRecord], int]:
        term = f"%{query}%"
        if kind == "from":
            cond = Message.from_addr.ilike(term)
        elif kind == "to":
            cond = or_(
                Message.raw.ilike(term),
                cast(Message.to_addrs, String).ilike(term),
            )
        else:  # containing
            cond = or_(
                Message.raw.ilike(term),
                Message.subject.ilike(term),
                Message.text.ilike(term),
                Message.html.ilike(term),
            )
        async with self._session_factory() as session:
            total = await session.scalar(select(func.count()).select_from(Message).where(cond))
            stmt = (
                select(Message)
                .where(cond)
                .order_by(Message.date.desc())
                .offset(max(start, 0))
                .limit(max(1, min(limit, 250)))
            )
            rows = (await session.scalars(stmt)).all()
            return [self._to_record(r) for r in rows], int(total or 0)

    async def count(self) -> int:
        async with self._session_factory() as session:
            return int(await session.scalar(select(func.count()).select_from(Message)) or 0)

    async def delete_one(self, message_id: str) -> bool:
        async with self._session_factory() as session:
            result = await session.execute(delete(Message).where(Message.id == message_id))
            await session.commit()
            return bool(result.rowcount)

    async def delete_all(self) -> int:
        async with self._session_factory() as session:
            result = await session.execute(delete(Message))
            await session.commit()
            return int(result.rowcount or 0)

    async def update(self, message_id: str, fields: dict[str, Any]) -> bool:
        allowed = {k: v for k, v in fields.items() if k in {"is_read", "is_error", "is_forwarded"}}
        if not allowed:
            return False
        async with self._session_factory() as session:
            result = await session.execute(
                update(Message).where(Message.id == message_id).values(**allowed)
            )
            await session.commit()
            return bool(result.rowcount)

    async def stats(self) -> StorageStats:
        start_today = datetime.now(timezone.utc).replace(
            hour=0, minute=0, second=0, microsecond=0, tzinfo=None
        )
        async with self._session_factory() as session:

            async def c(cond=None) -> int:
                stmt = select(func.count()).select_from(Message)
                if cond is not None:
                    stmt = stmt.where(cond)
                return int(await session.scalar(stmt) or 0)

            return StorageStats(
                total=await c(),
                unread=await c(Message.is_read.is_(False)),
                read=await c(Message.is_read.is_(True)),
                errors=await c(Message.is_error.is_(True)),
                forwarded=await c(Message.is_forwarded.is_(True)),
                with_attachments=await c(Message.has_attachments.is_(True)),
                today=await c(Message.created_at >= start_today),
            )

    async def cleanup(self, older_than: datetime) -> int:
        async with self._session_factory() as session:
            result = await session.execute(
                delete(Message).where(Message.created_at < _naive_utc(older_than))
            )
            await session.commit()
            return int(result.rowcount or 0)
