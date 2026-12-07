from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

from app.core.logging import get_logger
from app.storage.base import MessageRecord
from app.storage.memory import MemoryStorage

log = get_logger(__name__)


class FileStorage(MemoryStorage):
    """File-backed storage: one JSON document per message under ``storage_path``.

    An in-memory index is kept for fast reads; writes are flushed to disk so data
    survives restarts. Suitable for a test mail server without a database.
    """

    def __init__(self, path: str) -> None:
        super().__init__()
        self._dir = Path(path)
        self._loaded = False

    def _file(self, message_id: str) -> Path:
        safe = "".join(c for c in message_id if c.isalnum() or c in "-_.@")
        return self._dir / f"{safe}.json"

    async def init(self) -> None:
        self._dir.mkdir(parents=True, exist_ok=True)
        if self._loaded:
            return
        for path in self._dir.glob("*.json"):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                record = MessageRecord.model_validate(data)
                self._messages[record.id] = record
            except (OSError, ValueError) as exc:
                log.warning("Skipping unreadable message file %s: %s", path.name, exc)
        self._loaded = True

    async def store(self, record: MessageRecord) -> str:
        await super().store(record)
        self._write(record)
        return record.id

    def _write(self, record: MessageRecord) -> None:
        self._dir.mkdir(parents=True, exist_ok=True)
        tmp = self._file(record.id).with_suffix(".json.tmp")
        tmp.write_text(record.model_dump_json(indent=None), encoding="utf-8")
        tmp.replace(self._file(record.id))

    async def delete_one(self, message_id: str) -> bool:
        existed = await super().delete_one(message_id)
        if existed:
            self._file(message_id).unlink(missing_ok=True)
        return existed

    async def delete_all(self) -> int:
        n = await super().delete_all()
        for path in self._dir.glob("*.json"):
            path.unlink(missing_ok=True)
        return n

    async def update(self, message_id: str, fields: dict[str, Any]) -> bool:
        changed = await super().update(message_id, fields)
        record = self._messages.get(message_id)
        if changed and record:
            self._write(record)
        return changed

    async def cleanup(self, older_than: datetime) -> int:
        cutoff = _utc(older_than)
        ids = [mid for mid, r in self._messages.items() if _utc(r.created_at) < cutoff]
        for mid in ids:
            await self.delete_one(mid)
        return len(ids)


def _utc(dt: datetime) -> datetime:
    from datetime import timezone

    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt
