from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import client_ip, require_admin, require_viewer
from app.core.config import settings
from app.db.session import get_session
from app.models.user import User
from app.services.audit_service import record_audit
from app.smtp.server import smtp_controller
from app.smtp.state import smtp_state

router = APIRouter(prefix="/smtp", tags=["smtp"])


class SmtpStatus(BaseModel):
    running: bool
    host: str
    port: int
    connections: int
    total_connections: int
    received: int
    failed: int
    auth_required: bool
    starttls: bool
    max_message_size: int
    max_connections: int
    timeout: int
    last_error: str


class SmtpConfig(BaseModel):
    enabled: bool
    host: str
    port: int
    auth_required: bool
    starttls: bool
    max_message_size: int
    max_connections: int
    timeout: int


class SmtpTestResult(BaseModel):
    ok: bool
    detail: str


def _status() -> SmtpStatus:
    return SmtpStatus(
        running=smtp_state.running,
        host=settings.smtp_host,
        port=settings.smtp_port,
        connections=smtp_state.connections,
        total_connections=smtp_state.total_connections,
        received=smtp_state.received,
        failed=smtp_state.failed,
        auth_required=settings.smtp_auth_required,
        starttls=settings.smtp_starttls,
        max_message_size=settings.smtp_max_message_size,
        max_connections=settings.smtp_max_connections,
        timeout=settings.smtp_timeout,
        last_error=smtp_state.last_error,
    )


@router.get("/status", response_model=SmtpStatus)
async def status(_: User = Depends(require_viewer)) -> SmtpStatus:
    return _status()


@router.get("/config", response_model=SmtpConfig)
async def config(_: User = Depends(require_admin)) -> SmtpConfig:
    return SmtpConfig(
        enabled=settings.smtp_enabled,
        host=settings.smtp_host,
        port=settings.smtp_port,
        auth_required=settings.smtp_auth_required,
        starttls=settings.smtp_starttls,
        max_message_size=settings.smtp_max_message_size,
        max_connections=settings.smtp_max_connections,
        timeout=settings.smtp_timeout,
    )


@router.post("/start", response_model=SmtpStatus)
async def start(
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> SmtpStatus:
    await smtp_controller.start()
    await record_audit(
        session, user=user, action="smtp.start", resource="smtp", ip_address=client_ip(request)
    )
    return _status()


@router.post("/stop", response_model=SmtpStatus)
async def stop(
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> SmtpStatus:
    await smtp_controller.stop()
    await record_audit(
        session, user=user, action="smtp.stop", resource="smtp", ip_address=client_ip(request)
    )
    return _status()


@router.post("/restart", response_model=SmtpStatus)
async def restart(
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> SmtpStatus:
    await smtp_controller.restart()
    await record_audit(
        session, user=user, action="smtp.restart", resource="smtp", ip_address=client_ip(request)
    )
    return _status()


@router.post("/test", response_model=SmtpTestResult)
async def test_connection(_: User = Depends(require_admin)) -> SmtpTestResult:
    """Open a TCP connection to the local SMTP listener and read its banner."""
    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(
                "127.0.0.1" if settings.smtp_host in {"0.0.0.0", ""} else settings.smtp_host,
                settings.smtp_port,
            ),
            timeout=5,
        )
        banner = await asyncio.wait_for(reader.readline(), timeout=5)
        writer.close()
        await writer.wait_closed()
        return SmtpTestResult(ok=True, detail=banner.decode(errors="replace").strip() or "connected")
    except Exception as exc:  # noqa: BLE001
        return SmtpTestResult(ok=False, detail=str(exc)[:200])
