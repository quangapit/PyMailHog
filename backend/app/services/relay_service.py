from __future__ import annotations

import asyncio
from email.message import EmailMessage

import aiosmtplib

from app.core.crypto import decrypt_secret
from app.core.logging import get_logger
from app.models.relay import RelayConfig
from app.realtime.events import EventType, bus
from app.schemas.relay import RelayResult
from app.storage.base import StorageProvider

log = get_logger(__name__)

MAX_ATTEMPTS = 3
_BACKOFF_SECONDS = (1, 3)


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


async def send_raw(
    *,
    host: str,
    port: int,
    username: str,
    password: str,
    encryption: str,
    sender: str,
    recipient: str,
    raw: bytes,
    timeout: int = 30,
    max_attempts: int = MAX_ATTEMPTS,
) -> RelayResult:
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
    sender: str,
    recipient: str,
    subject: str,
    body: str,
    timeout: int = 30,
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
        sender=sender,
        recipient=recipient,
        raw=msg.as_bytes(),
        timeout=timeout,
        max_attempts=1,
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
        sender=relay.sender,
        recipient=recipient,
        raw=record.raw.encode("utf-8", errors="replace"),
        timeout=relay.timeout,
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
    sender: str,
    recipient: str,
    timeout: int = 15,
) -> RelayResult:
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = recipient
    msg["Subject"] = "PyMailHog SMTP relay test"
    msg.set_content("This is a test message sent by PyMailHog to verify SMTP relay settings.")
    return await send_raw(
        host=host,
        port=port,
        username=username,
        password=password,
        encryption=encryption,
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
