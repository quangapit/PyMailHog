from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.storage.base import MessageQuery, MessageRecord, StorageProvider, StorageStats


def _to_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _matches(record: MessageRecord, q: MessageQuery) -> bool:
    if q.search:
        term = q.search.lower()
        haystack = " ".join(
            [record.subject, record.from_addr, record.raw, record.text or "", record.html or ""]
        ).lower()
        if term not in haystack:
            return False
    if q.from_addr and q.from_addr.lower() not in record.from_addr.lower():
        return False
    if q.to_addr:
        term = q.to_addr.lower()
        if not any(term in a.lower() for a in record.to_addrs + record.cc + record.bcc):
            if term not in record.raw.lower():
                return False
    if q.subject and q.subject.lower() not in record.subject.lower():
        return False
    if q.since and _to_utc(record.date) < _to_utc(q.since):
        return False
    if q.until and _to_utc(record.date) > _to_utc(q.until):
        return False
    if q.has_attachment is not None and record.has_attachments != q.has_attachment:
        return False
    if q.is_read is not None and record.is_read != q.is_read:
        return False
    if q.is_error is not None and record.is_error != q.is_error:
        return False
    return True


class MemoryStorage(StorageProvider):
    """Process-local in-memory storage. Data is lost on restart."""

    def __init__(self) -> None:
        self._messages: dict[str, MessageRecord] = {}

    async def init(self) -> None:
        return None

    async def store(self, record: MessageRecord) -> str:
        self._messages[record.id] = record
        return record.id

    async def get(self, message_id: str) -> MessageRecord | None:
        return self._messages.get(message_id)

    async def query(self, q: MessageQuery) -> tuple[list[MessageRecord], int]:
        rows = [r for r in self._messages.values() if _matches(r, q)]
        rows.sort(key=lambda r: _to_utc(r.date), reverse=(q.sort != "date_asc"))
        total = len(rows)
        start = max(q.start, 0)
        return rows[start : start + max(1, min(q.limit, 500))], total

    async def search(
        self, kind: str, query: str, start: int, limit: int
    ) -> tuple[list[MessageRecord], int]:
        term = query.lower()
        rows: list[MessageRecord] = []
        for r in self._messages.values():
            if kind == "from":
                hay = f"{r.from_addr} {r.from_name}".lower()
            elif kind == "to":
                hay = " ".join(r.to_addrs + r.cc + r.bcc).lower()
            else:
                hay = " ".join([r.subject, r.text or "", r.html or "", r.raw]).lower()
            if term in hay:
                rows.append(r)
        rows.sort(key=lambda r: _to_utc(r.date), reverse=True)
        total = len(rows)
        s = max(start, 0)
        return rows[s : s + max(1, min(limit, 250))], total

    async def count(self) -> int:
        return len(self._messages)

    async def delete_one(self, message_id: str) -> bool:
        return self._messages.pop(message_id, None) is not None

    async def delete_all(self) -> int:
        n = len(self._messages)
        self._messages.clear()
        return n

    async def update(self, message_id: str, fields: dict[str, Any]) -> bool:
        record = self._messages.get(message_id)
        if not record:
            return False
        for key in ("is_read", "is_error", "is_forwarded"):
            if key in fields:
                setattr(record, key, bool(fields[key]))
        record.updated_at = datetime.now(timezone.utc)
        return True

    async def stats(self) -> StorageStats:
        today = datetime.now(timezone.utc).date()
        rows = list(self._messages.values())
        return StorageStats(
            total=len(rows),
            unread=sum(1 for r in rows if not r.is_read),
            read=sum(1 for r in rows if r.is_read),
            errors=sum(1 for r in rows if r.is_error),
            forwarded=sum(1 for r in rows if r.is_forwarded),
            with_attachments=sum(1 for r in rows if r.has_attachments),
            today=sum(1 for r in rows if _to_utc(r.created_at).date() == today),
        )

    async def cleanup(self, older_than: datetime) -> int:
        cutoff = _to_utc(older_than)
        stale = [mid for mid, r in self._messages.items() if _to_utc(r.created_at) < cutoff]
        for mid in stale:
            del self._messages[mid]
        return len(stale)
