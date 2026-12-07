from __future__ import annotations

import asyncio
import smtplib
from email.message import EmailMessage


def _send(port: int = 2525) -> None:
    msg = EmailMessage()
    msg["From"] = "sender@example.com"
    msg["To"] = "receiver@example.com"
    msg["Subject"] = "SMTP integration"
    msg.set_content("Hello via SMTP")
    with smtplib.SMTP("127.0.0.1", port, timeout=10) as smtp:
        smtp.send_message(msg)


async def test_smtp_receive_appears_in_inbox(client, auth_headers, smtp_server) -> None:
    await asyncio.to_thread(_send)

    resp = None
    for _ in range(50):
        resp = await client.get("/api/v1/messages", headers=auth_headers)
        if resp.json()["total"] >= 1:
            break
        await asyncio.sleep(0.1)

    body = resp.json()
    assert body["total"] == 1, body
    item = body["items"][0]
    assert item["subject"] == "SMTP integration"
    assert item["from_addr"] == "sender@example.com"
    assert item["to_addrs"] == ["receiver@example.com"]

    detail = await client.get(f"/api/v1/messages/{item['id']}", headers=auth_headers)
    assert detail.status_code == 200
    assert "Hello via SMTP" in detail.json()["text"]
