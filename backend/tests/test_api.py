from __future__ import annotations

import os

from app.services.message_service import store_incoming
from app.storage import get_storage

ADMIN_EMAIL = os.environ["ADMIN_EMAIL"]
ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]


async def _seed(subject: str = "Hello", from_addr: str = "a@example.com", to: str = "b@example.com"):
    raw = (
        f"From: {from_addr}\r\nTo: {to}\r\nSubject: {subject}\r\n"
        f"Date: Mon, 07 Dec 2026 10:00:00 +0000\r\n\r\nbody text for {subject}"
    ).encode()
    return await store_incoming(
        raw, envelope_from=from_addr, envelope_to=[to], storage=get_storage()
    )


async def test_health_is_public(client) -> None:
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] in {"up", "degraded"}
    assert "database" in body["services"]


async def test_messages_require_auth(client) -> None:
    resp = await client.get("/api/v1/messages")
    assert resp.status_code == 401


async def test_login_and_me(client) -> None:
    resp = await client.post(
        "/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["role"] == "superadmin"


async def test_wrong_password_rejected(client) -> None:
    resp = await client.post(
        "/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong-password"}
    )
    assert resp.status_code == 401


async def test_list_and_detail(client, auth_headers) -> None:
    record = await _seed("First mail")
    await _seed("Second mail")

    resp = await client.get("/api/v1/messages", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 2
    assert body["count"] == 2
    assert body["items"][0]["subject"] in {"First mail", "Second mail"}

    detail = await client.get(f"/api/v1/messages/{record.id}", headers=auth_headers)
    assert detail.status_code == 200
    data = detail.json()
    assert data["subject"] == "First mail"
    assert "body text for First mail" in data["text"]

    missing = await client.get("/api/v1/messages/does-not-exist", headers=auth_headers)
    assert missing.status_code == 404


async def test_search_and_filters(client, auth_headers) -> None:
    await _seed("Invoice 100")
    await _seed("Report 200")
    await _seed("Invoice 300")

    resp = await client.get("/api/v1/messages", params={"search": "Invoice"}, headers=auth_headers)
    assert resp.json()["total"] == 2

    resp = await client.get("/api/v1/messages", params={"subject": "Report"}, headers=auth_headers)
    assert resp.json()["total"] == 1


async def test_mark_read(client, auth_headers) -> None:
    record = await _seed("Unread")
    resp = await client.patch(
        f"/api/v1/messages/{record.id}", json={"is_read": True}, headers=auth_headers
    )
    assert resp.status_code == 200
    assert resp.json()["is_read"] is True


async def test_source_download_and_attachment(client, auth_headers) -> None:
    from tests.test_mime import build_message

    raw = build_message()
    record = await store_incoming(
        raw,
        envelope_from="alice@example.com",
        envelope_to=["bob@example.com"],
        storage=get_storage(),
    )

    source = await client.get(f"/api/v1/messages/{record.id}/source", headers=auth_headers)
    assert source.status_code == 200
    assert "Subject: Test subject" in source.text

    download = await client.get(f"/api/v1/messages/{record.id}/download", headers=auth_headers)
    assert download.status_code == 200
    assert download.headers["content-type"].startswith("message/rfc822")

    detail = await client.get(f"/api/v1/messages/{record.id}", headers=auth_headers)
    attachments = detail.json()["attachments"]
    assert len(attachments) == 1
    index = attachments[0]["index"]

    att = await client.get(
        f"/api/v1/messages/{record.id}/attachments/{index}", headers=auth_headers
    )
    assert att.status_code == 200
    assert att.content == b"\x00\x01binarydata"
    assert "attachment" in att.headers["content-disposition"]


async def test_delete_one_and_all(client, auth_headers) -> None:
    first = await _seed("one")
    await _seed("two")

    resp = await client.delete(f"/api/v1/messages/{first.id}", headers=auth_headers)
    assert resp.status_code == 200

    resp = await client.get("/api/v1/messages", headers=auth_headers)
    assert resp.json()["total"] == 1

    resp = await client.delete("/api/v1/messages", headers=auth_headers)
    assert resp.status_code == 200

    resp = await client.get("/api/v1/messages", headers=auth_headers)
    assert resp.json()["total"] == 0


async def test_bulk_delete(client, auth_headers) -> None:
    a = await _seed("bulk a")
    b = await _seed("bulk b")
    resp = await client.post(
        "/api/v1/messages/bulk-delete",
        json={"ids": [a.id, b.id]},
        headers=auth_headers,
    )
    assert resp.status_code == 200
    assert "2" in resp.json()["detail"]


async def test_stats(client, auth_headers) -> None:
    await _seed("stat one")
    record = await _seed("stat two")
    await client.patch(
        f"/api/v1/messages/{record.id}", json={"is_read": True}, headers=auth_headers
    )
    resp = await client.get("/api/v1/stats", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 2
    assert body["read"] == 1
    assert body["unread"] == 1
    assert any(s["name"] == "smtp" for s in body["services"])


async def test_timeseries(client, auth_headers) -> None:
    await _seed("ts one")
    resp = await client.get(
        "/api/v1/stats/timeseries", params={"granularity": "day", "points": 7}, headers=auth_headers
    )
    assert resp.status_code == 200
    assert len(resp.json()["points"]) == 7
    assert sum(p["count"] for p in resp.json()["points"]) == 1
