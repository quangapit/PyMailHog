from __future__ import annotations

import asyncio

from app.realtime.events import bus
from app.services.message_service import store_incoming
from app.storage import get_storage


async def test_email_received_event_published() -> None:
    async with bus.subscribe() as queue:
        await store_incoming(
            b"Subject: realtime\r\n\r\nbody",
            envelope_from="a@example.com",
            envelope_to=["b@example.com"],
            storage=get_storage(),
        )
        event = await asyncio.wait_for(queue.get(), timeout=2)
        assert event["type"] == "email.received"
        assert event["data"]["subject"] == "realtime"


async def test_email_deleted_event_published() -> None:
    record = await store_incoming(
        b"Subject: to-delete\r\n\r\nbody",
        envelope_from="a@example.com",
        envelope_to=["b@example.com"],
        storage=get_storage(),
    )
    async with bus.subscribe() as queue:
        from app.services.message_service import delete_message

        await delete_message(get_storage(), record.id)
        event = await asyncio.wait_for(queue.get(), timeout=2)
        assert event["type"] == "email.deleted"
        assert event["data"]["id"] == record.id
