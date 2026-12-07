from __future__ import annotations

import asyncio
import secrets
import ssl
from typing import Any

from aiosmtpd.smtp import SMTP, AuthResult, Envelope, LoginPassword, Session

from app.core.config import settings
from app.core.logging import get_logger
from app.realtime.events import EventType, bus
from app.smtp.state import smtp_state
from app.services.message_service import store_incoming
from app.storage import get_storage
from app.storage.base import StorageProvider

log = get_logger(__name__)


def _publish(event_type: str, data: dict[str, Any]) -> None:
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    loop.create_task(bus.publish(event_type, data))


async def auth_callback(
    server: SMTP, session: Session, envelope: Envelope, mechanism: str, auth_data: Any
) -> AuthResult:
    """Validate SMTP AUTH against the configured username/password."""
    if not settings.smtp_username:
        return AuthResult(success=True)
    if isinstance(auth_data, LoginPassword):
        ok_user = secrets.compare_digest(auth_data.login, settings.smtp_username.encode())
        ok_pass = secrets.compare_digest(auth_data.password, settings.smtp_password.encode())
        if ok_user and ok_pass:
            return AuthResult(success=True)
    return AuthResult(success=False, handled=False)


class MailHandler:
    """aiosmtpd handler that parses and stores accepted messages."""

    def __init__(self, storage: StorageProvider) -> None:
        self.storage = storage

    async def handle_DATA(self, server: SMTP, session: Session, envelope: Envelope) -> str:
        try:
            content = envelope.content
            raw = content if isinstance(content, bytes) else str(content).encode()
            record = await store_incoming(
                raw,
                envelope_from=envelope.mail_from or "",
                envelope_to=list(envelope.rcpt_tos),
                storage=self.storage,
                hostname=settings.hostname,
            )
            smtp_state.received += 1
            log.info("SMTP accepted %s (%d bytes)", record.id, record.size)
            return "250 Message accepted for delivery"
        except Exception as exc:  # noqa: BLE001 - never lose the connection silently
            smtp_state.failed += 1
            log.exception("Failed to store incoming message: %s", exc)
            _publish(EventType.SMTP_ERROR, {"error": str(exc)[:200]})
            return "451 Requested action aborted: local error in processing"

    async def handle_exception(self, error: Exception) -> str:
        smtp_state.failed += 1
        log.error("SMTP session error: %s", error)
        _publish(EventType.SMTP_ERROR, {"error": str(error)[:200]})
        return "500 Error: " + str(error)[:120]


class TrackedSMTP(SMTP):
    """SMTP protocol that enforces max connections and emits lifecycle events."""

    _counted = False

    def connection_made(self, transport: asyncio.BaseTransport) -> None:  # type: ignore[override]
        if smtp_state.connections >= settings.smtp_max_connections:
            transport.close()
            _publish(EventType.SMTP_ERROR, {"error": "max connections reached"})
            return
        super().connection_made(transport)
        self._counted = True
        smtp_state.connections += 1
        smtp_state.total_connections += 1
        peer = transport.get_extra_info("peername")
        _publish(EventType.SMTP_CONNECTED, {"peer": str(peer) if peer else ""})

    def connection_lost(self, exc: Exception | None) -> None:  # type: ignore[override]
        super().connection_lost(exc)
        if self._counted:
            self._counted = False
            smtp_state.connections = max(0, smtp_state.connections - 1)
            _publish(EventType.SMTP_DISCONNECTED, {"error": str(exc) if exc else ""})


class SmtpServerController:
    """Start/stop the SMTP listener inside the app's running event loop."""

    def __init__(self) -> None:
        self._server: asyncio.AbstractServer | None = None

    @property
    def is_running(self) -> bool:
        return self._server is not None and self._server.is_serving()

    async def start(self) -> bool:
        if not settings.smtp_enabled or self.is_running:
            return self.is_running
        storage = get_storage()
        handler = MailHandler(storage)

        tls_context: ssl.SSLContext | None = None
        if settings.smtp_starttls and settings.smtp_tls_cert and settings.smtp_tls_key:
            tls_context = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
            tls_context.load_cert_chain(settings.smtp_tls_cert, settings.smtp_tls_key)

        loop = asyncio.get_running_loop()
        try:
            self._server = await loop.create_server(
                lambda: TrackedSMTP(
                    handler,
                    hostname=settings.hostname,
                    data_size_limit=settings.smtp_max_message_size,
                    timeout=settings.smtp_timeout,
                    auth_required=settings.smtp_auth_required,
                    auth_callback=auth_callback,
                    auth_require_tls=bool(tls_context),
                    tls_context=tls_context,
                    require_starttls=bool(tls_context),
                ),
                host=settings.smtp_host,
                port=settings.smtp_port,
            )
        except OSError as exc:
            smtp_state.last_error = str(exc)
            log.error("Could not start SMTP server on %s:%s: %s", settings.smtp_host, settings.smtp_port, exc)
            return False

        smtp_state.mark_started(settings.smtp_host, settings.smtp_port)
        log.info("SMTP server listening on %s:%s", settings.smtp_host, settings.smtp_port)
        return True

    async def stop(self) -> None:
        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()
            self._server = None
        smtp_state.mark_stopped()
        log.info("SMTP server stopped")

    async def restart(self) -> bool:
        await self.stop()
        return await self.start()


smtp_controller = SmtpServerController()
