from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.db.session import AsyncSessionLocal
from app.storage.base import AttachmentMeta, MessageQuery, MessageRecord
from app.storage.file import FileStorage
from app.storage.memory import MemoryStorage
from app.storage.sql import SQLStorage


def make_record(
    mid: str,
    *,
    subject: str = "subject",
    from_addr: str = "a@example.com",
    to_addrs: list[str] | None = None,
    text: str = "body",
    date: datetime | None = None,
    is_read: bool = False,
    attachments: list[AttachmentMeta] | None = None,
) -> MessageRecord:
    now = datetime.now(timezone.utc)
    return MessageRecord(
        id=mid,
        message_id=mid,
        from_addr=from_addr,
        to_addrs=to_addrs or ["b@example.com"],
        subject=subject,
        date=date or now,
        size=len(text),
        raw=f"Subject: {subject}\r\n\r\n{text}",
        text=text,
        headers={"From": [from_addr]},
        is_read=is_read,
        attachments=attachments or [],
        has_attachments=bool(attachments),
        created_at=date or now,
        updated_at=now,
    )


async def _exercise(provider) -> None:
    await provider.init()
    base = datetime.now(timezone.utc)
    older = base - timedelta(days=2)
    await provider.store(
        make_record("m1", subject="Alpha report", from_addr="alice@x.com", text="hello alpha", date=base)
    )
    await provider.store(
        make_record(
            "m2",
            subject="Beta invoice",
            from_addr="bob@x.com",
            text="hello beta",
            date=base + timedelta(seconds=1),
            is_read=True,
        )
    )
    await provider.store(
        make_record(
            "m3",
            subject="Gamma with file",
            to_addrs=["carol@x.com"],
            date=older,
            attachments=[AttachmentMeta(index=1, filename="f.txt", content_type="text/plain", size=3)],
        )
    )

    assert await provider.count() == 3

    got = await provider.get("m1")
    assert got is not None and got.subject == "Alpha report"
    assert await provider.get("missing") is None

    items, total = await provider.query(MessageQuery(sort="date_desc", limit=10))
    assert total == 3
    assert items[0].id == "m2"  # newest first
    assert items[-1].id == "m3"  # oldest last

    items, total = await provider.query(MessageQuery(search="beta", limit=10))
    assert total == 1 and items[0].id == "m2"

    items, total = await provider.query(MessageQuery(from_addr="alice", limit=10))
    assert total == 1 and items[0].id == "m1"

    items, total = await provider.query(MessageQuery(to_addr="carol", limit=10))
    assert total == 1 and items[0].id == "m3"

    items, total = await provider.query(MessageQuery(has_attachment=True, limit=10))
    assert total == 1 and items[0].id == "m3"

    items, total = await provider.query(MessageQuery(is_read=True, limit=10))
    assert total == 1 and items[0].id == "m2"

    items, total = await provider.search("from", "bob", 0, 10)
    assert total == 1 and items[0].id == "m2"

    items, total = await provider.search("containing", "hello alpha", 0, 10)
    assert total == 1 and items[0].id == "m1"

    assert await provider.update("m1", {"is_read": True}) is True
    assert (await provider.get("m1")).is_read is True
    assert await provider.update("nope", {"is_read": True}) is False

    stats = await provider.stats()
    assert stats.total == 3
    assert stats.unread == 1
    assert stats.read == 2
    assert stats.with_attachments == 1

    assert await provider.delete_one("m2") is True
    assert await provider.delete_one("m2") is False
    assert await provider.count() == 2

    removed = await provider.cleanup(datetime.now(timezone.utc) - timedelta(days=1))
    assert removed == 1  # m3 is 2 days old

    assert await provider.delete_all() == 1
    assert await provider.count() == 0


async def test_memory_storage() -> None:
    await _exercise(MemoryStorage())


async def test_file_storage_persists(tmp_path) -> None:
    provider = FileStorage(str(tmp_path))
    await _exercise(provider)

    # Re-open from disk: messages should survive a restart.
    again = FileStorage(str(tmp_path))
    await again.init()
    await again.store(make_record("persist1", subject="Survives restart"))
    reopened = FileStorage(str(tmp_path))
    await reopened.init()
    assert await reopened.count() == 1
    assert (await reopened.get("persist1")).subject == "Survives restart"


async def test_sql_storage() -> None:
    await _exercise(SQLStorage(AsyncSessionLocal))
