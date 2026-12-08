from __future__ import annotations

import asyncio
import email
import os
from email.message import EmailMessage

import aiosmtplib
import httpx

from app.core.crypto import decrypt_secret
from app.core.logging import get_logger
from app.models.relay import RelayConfig
from app.realtime.events import EventType, bus
from app.schemas.relay import RelayResult
from app.storage.base import StorageProvider

log = get_logger(__name__)

MAX_ATTEMPTS = 3
_BACKOFF_SECONDS = (1, 3)

# HTTP email provider (Resend). Kept optional: only used when provider == "http".
RESEND_API_URL = "https://api.resend.com/emails"
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "")


def _client(
    host: str,
    port: int,
    encryption: str,
    timeout: int,
    username: str = "",
    password: str = "",
) -> aiosmtplib.SMTP:
    return aiosmtplib.SMTP(
        hostname=host,
        port=port,
        timeout=timeout,
        use_tls=(encryption == "ssl"),
        start_tls=(encryption == "starttls"),
    )


async def test_connection(
    *,
    host: str,
    port: int,
    username: str,
    password: str,
    encryption: str,
    timeout: int = 10,
) -> RelayResult:
    client = _client(host, port, encryption, timeout, username, password)
    try:
        await client.connect()
        if username:
            await client.login(username, password)
        await client.quit()
        return RelayResult(ok=True, detail="Connection and authentication succeeded")
    except Exception as exc:  # noqa: BLE001 - surface the server's error to admin
        await _safe_quit(client)
        return RelayResult(ok=False, detail=_scrub(exc))
    finally:
        await _safe_close(client)


async def send_http(
    *,
    host: str,
    port: int,
    username: str,
    password: str,
    encryption: str,
    sender: str,
    recipient: str,
    subject: str,
    body: str,
    timeout: int = 30,
    api_key: str = "",
) -> RelayResult:
    """Send via HTTP email API (Resend). Per-relay api_key wins over env RESEND_API_KEY."""
    key = api_key or RESEND_API_KEY
    if not key:
        return RelayResult(ok=False, detail="RESEND_API_KEY not configured")
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                RESEND_API_URL,
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": sender,
                    "to": [recipient],
                    "subject": subject,
                    "text": body,
                },
            )
        if resp.is_success:
            return RelayResult(ok=True, detail="Message sent via HTTP email API", attempts=1)
        return RelayResult(
            ok=False,
            detail=f"HTTP {resp.status_code}: {resp.text[:200]}",
            attempts=1,
        )
    except Exception as exc:  # noqa: BLE001 - surface provider error to admin
        return RelayResult(ok=False, detail=str(exc)[:500], attempts=1)


async def send_raw(
    *,
    host: str,
    port: int,
    username: str,
    password: str,
    encryption: str,
    provider: str = "smtp",
    sender: str,
    recipient: str,
    raw: bytes,
    timeout: int = 30,
    max_attempts: int = MAX_ATTEMPTS,
    api_key: str = "",
) -> RelayResult:
    if provider == "http":
        # HTTP provider does not use SMTP; reconstruct fields from the raw MIME.
        try:
            msg = email.message_from_bytes(raw)
        except Exception:  # noqa: BLE001
            msg = None
        subject = msg["Subject"] if msg is not None else ""
        body = ""
        if msg is not None:
            if msg.is_multipart():
                for part in msg.walk():
                    if part.get_content_type() == "text/plain":
                        body = part.get_payload(decode=True).decode(
                            part.get_content_charset() or "utf-8", errors="replace"
                        )
                        break
            else:
                body = msg.get_payload(decode=True).decode(
                    msg.get_content_charset() or "utf-8", errors="replace"
                )
        if not body:
            body = raw.decode("utf-8", errors="replace")
        return await send_http(
            host=host,
            port=port,
            username=username,
            password=password,
            encryption=encryption,
            sender=sender,
            recipient=recipient,
            subject=subject or "",
            body=body,
            timeout=timeout,
            api_key=api_key,
        )

    last_error = ""
    for attempt in range(1, max_attempts + 1):
        client = _client(host, port, encryption, timeout, username, password)
        try:
            await client.connect()
            if username:
                await client.login(username, password)
            await client.sendmail(sender, [recipient], raw)
            await client.quit()
            return RelayResult(ok=True, detail="Message relayed", attempts=attempt)
        except Exception as exc:  # noqa: BLE001
            last_error = _scrub(exc)
            log.warning("Relay attempt %d/%d failed: %s", attempt, max_attempts, last_error)
        finally:
            await _safe_close(client)
        if attempt < max_attempts:
            await asyncio.sleep(_BACKOFF_SECONDS[min(attempt - 1, len(_BACKOFF_SECONDS) - 1)])
    return RelayResult(ok=False, detail=last_error or "Relay failed", attempts=max_attempts)


async def send_composed(
    *,
    host: str,
    port: int,
    username: str,
    password: str,
    encryption: str,
    provider: str = "smtp",
    sender: str,
    recipient: str,
    subject: str,
    body: str,
    timeout: int = 30,
    api_key: str = "",
) -> RelayResult:
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = recipient
    msg["Subject"] = subject
    msg.set_content(body)
    # One attempt only: retrying after a partial success could send duplicates.
    return await send_raw(
        host=host,
        port=port,
        username=username,
        password=password,
        encryption=encryption,
        provider=provider,
        sender=sender,
        recipient=recipient,
        raw=msg.as_bytes(),
        timeout=timeout,
        max_attempts=1,
        api_key=api_key,
    )


async def relay_message(
    *,
    storage: StorageProvider,
    relay: RelayConfig,
    message_id: str,
    recipient: str,
    password: str | None = None,
) -> RelayResult:
    """Send a stored message through the configured relay; mark forwarded on success."""
    record = await storage.get(message_id)
    if not record:
        return RelayResult(ok=False, detail="Message not found")

    result = await send_raw(
        host=relay.host,
        port=relay.port,
        username=relay.username,
        password=password if password is not None else decrypt_secret(relay.password_enc),
        encryption=relay.encryption,
        provider=relay.provider,
        sender=relay.sender,
        recipient=recipient,
        raw=record.raw.encode("utf-8", errors="replace"),
        timeout=relay.timeout,
        api_key=decrypt_secret(getattr(relay, "api_key_enc", "") or ""),
    )
    if result.ok:
        await storage.update(message_id, {"is_forwarded": True})
        await bus.publish(
            EventType.RELAY_SUCCESS, {"id": message_id, "to": recipient, "relay": relay.name}
        )
    else:
        await bus.publish(
            EventType.RELAY_FAILED,
            {"id": message_id, "to": recipient, "relay": relay.name, "error": result.detail},
        )
    return result


async def send_test_email(
    *,
    host: str,
    port: int,
    username: str,
    password: str,
    encryption: str,
    provider: str = "smtp",
    sender: str,
    recipient: str,
    timeout: int = 15,
    api_key: str = "",
) -> RelayResult:
    subject = "PyMailHog SMTP relay test"
    body = "This is a test message sent by PyMailHog to verify SMTP relay settings."
    if provider == "http":
        return await send_http(
            host=host,
            port=port,
            username=username,
            password=password,
            encryption=encryption,
            sender=sender,
            recipient=recipient,
            subject=subject,
            body=body,
            timeout=timeout,
            api_key=api_key,
        )
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = recipient
    msg["Subject"] = subject
    msg.set_content(body)
    return await send_raw(
        host=host,
        port=port,
        username=username,
        password=password,
        encryption=encryption,
        provider=provider,
        sender=sender,
        recipient=recipient,
        raw=msg.as_bytes(),
        timeout=timeout,
        max_attempts=1,
    )


async def _safe_quit(client: aiosmtplib.SMTP) -> None:
    try:
        if client.is_connected:
            await client.quit()
    except Exception:  # noqa: BLE001
        pass


async def _safe_close(client: aiosmtplib.SMTP) -> None:
    try:
        await client.close()
    except Exception:  # noqa: BLE001
        pass


def _scrub(exc: Exception) -> str:
    """Return an error string with credentials removed."""
    text = str(exc) or exc.__class__.__name__
    for marker in ("password", "passwd", "secret"):
        if marker in text.lower():
            return f"{exc.__class__.__name__} (details redacted)"
    return text[:500]
