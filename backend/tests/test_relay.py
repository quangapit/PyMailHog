from __future__ import annotations

import asyncio

from app.services import relay_service
from app.storage import get_storage
from app.storage.base import MessageQuery


async def test_connection_to_local_smtp(smtp_server) -> None:
    result = await relay_service.test_connection(
        host="127.0.0.1", port=2525, username="", password="", encryption="none", timeout=5
    )
    assert result.ok is True, result.detail


async def test_relay_delivers_message(smtp_server) -> None:
    result = await relay_service.send_raw(
        host="127.0.0.1",
        port=2525,
        username="",
        password="",
        encryption="none",
        sender="relay@example.com",
        recipient="dest@example.com",
        raw=b"Subject: relayed\r\nFrom: relay@example.com\r\nTo: dest@example.com\r\n\r\nhi",
        timeout=5,
    )
    assert result.ok is True, result.detail
    assert result.attempts >= 1

    for _ in range(50):
        if await get_storage().count() >= 1:
            break
        await asyncio.sleep(0.05)
    assert await get_storage().count() == 1


async def test_send_endpoint_delivers_composed_mail(client, auth_headers, smtp_server) -> None:
    created = await client.post(
        "/api/v1/relay",
        headers=auth_headers,
        json={
            "name": "local",
            "host": "127.0.0.1",
            "port": 2525,
            "username": "",
            "password": "",
            "encryption": "none",
            "sender": "sender@example.com",
            "timeout": 5,
            "is_default": True,
        },
    )
    assert created.status_code == 201, created.text

    response = await client.post(
        "/api/v1/relay/send",
        headers=auth_headers,
        json={
            "to": "dest@example.com",
            "subject": "Composed subject",
            "body": "hello from compose",
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["ok"] is True, response.json()

    for _ in range(50):
        if await get_storage().count() >= 1:
            break
        await asyncio.sleep(0.05)
    records, _ = await get_storage().query(MessageQuery(limit=10))
    assert records[0].subject == "Composed subject"
    assert "hello from compose" in (records[0].text or "")


async def test_relay_failure_is_reported() -> None:
    result = await relay_service.send_raw(
        host="127.0.0.1",
        port=1,
        username="",
        password="",
        encryption="none",
        sender="relay@example.com",
        recipient="dest@example.com",
        raw=b"Subject: fail\r\n\r\nbody",
        timeout=2,
        max_attempts=1,
    )
    assert result.ok is False
    assert result.attempts == 1
    assert result.detail
