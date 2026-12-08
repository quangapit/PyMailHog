from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import client_ip, require_admin
from app.core.crypto import encrypt_secret
from app.db.session import get_session
from app.models.relay_log import RelayLog
from app.models.user import User
from app.repositories.relay_repo import RelayRepository
from app.schemas.common import Page
from app.schemas.relay import (
    RelayConfigIn,
    RelayConfigOut,
    RelayLogOut,
    RelayResult,
    RelayTestRequest,
    SendMailRequest,
)
from app.services import relay_service
from app.services.audit_service import record_audit

router = APIRouter(prefix="/relay", tags=["relay"])


def _to_out(relay) -> RelayConfigOut:
    return RelayConfigOut(
        id=relay.id,
        name=relay.name,
        host=relay.host,
        port=relay.port,
        username=relay.username,
        encryption=relay.encryption,
        provider=relay.provider,
        sender=relay.sender,
        timeout=relay.timeout,
        is_default=relay.is_default,
        has_password=bool(relay.password_enc),
        has_api_key=bool(getattr(relay, "api_key_enc", "")),
        created_at=relay.created_at,
    )


@router.get("", response_model=list[RelayConfigOut])
async def list_relays(
    _: User = Depends(require_admin), session: AsyncSession = Depends(get_session)
) -> list[RelayConfigOut]:
    return [_to_out(r) for r in await RelayRepository(session).list()]


@router.get("/logs", response_model=Page[RelayLogOut])
async def relay_logs(
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    _: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> Page[RelayLogOut]:
    total = int(await session.scalar(select(func.count()).select_from(RelayLog)) or 0)
    rows = (
        await session.scalars(
            select(RelayLog)
            .order_by(RelayLog.created_at.desc(), RelayLog.id.desc())
            .offset(offset)
            .limit(limit)
        )
    ).all()
    return Page[RelayLogOut].build(
        [RelayLogOut.model_validate(r) for r in rows], total, offset, limit
    )


@router.post("", response_model=RelayConfigOut, status_code=status.HTTP_201_CREATED)
async def create_relay(
    body: RelayConfigIn,
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> RelayConfigOut:
    repo = RelayRepository(session)
    if await repo.by_name(body.name):
        raise HTTPException(status.HTTP_409_CONFLICT, "Relay with this name already exists")
    if body.is_default:
        await repo.clear_default()
    relay = await repo.create(
        name=body.name,
        host=body.host,
        port=body.port,
        username=body.username,
        password_enc=encrypt_secret(body.password),
        api_key_enc=encrypt_secret(body.api_key.strip()),
        encryption=body.encryption,
        provider=body.provider,
        sender=str(body.sender),
        timeout=body.timeout,
        is_default=body.is_default,
    )
    await record_audit(
        session,
        user=user,
        action="relay.create",
        resource="relay",
        detail={"id": relay.id, "name": relay.name},
        ip_address=client_ip(request),
    )
    return _to_out(relay)


@router.patch("/{relay_id}", response_model=RelayConfigOut)
async def update_relay(
    relay_id: int,
    body: RelayConfigIn,
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> RelayConfigOut:
    repo = RelayRepository(session)
    relay = await repo.get(relay_id)
    if not relay:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Relay not found")
    if body.is_default:
        await repo.clear_default(except_id=relay_id)
    fields = {
        "name": body.name,
        "host": body.host,
        "port": body.port,
        "username": body.username,
        "encryption": body.encryption,
        "provider": body.provider,
        "sender": str(body.sender),
        "timeout": body.timeout,
        "is_default": body.is_default,
    }
    if body.password:
        fields["password_enc"] = encrypt_secret(body.password)
    if body.api_key.strip():
        fields["api_key_enc"] = encrypt_secret(body.api_key.strip())
    relay = await repo.update(relay, **fields)
    await record_audit(
        session,
        user=user,
        action="relay.update",
        resource="relay",
        detail={"id": relay.id},
        ip_address=client_ip(request),
    )
    return _to_out(relay)


@router.delete("/{relay_id}")
async def delete_relay(
    relay_id: int,
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> dict[str, bool]:
    repo = RelayRepository(session)
    relay = await repo.get(relay_id)
    if not relay:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Relay not found")
    await repo.delete(relay)
    await record_audit(
        session,
        user=user,
        action="relay.delete",
        resource="relay",
        detail={"id": relay_id},
        ip_address=client_ip(request),
    )
    return {"ok": True}


@router.post("/test", response_model=RelayResult)
async def test_adhoc(body: RelayTestRequest, _: User = Depends(require_admin)) -> RelayResult:
    return await relay_service.test_connection(
        host=body.host,
        port=body.port,
        username=body.username,
        password=body.password,
        encryption=body.encryption,
        timeout=body.timeout,
    )


@router.post("/send", response_model=RelayResult)
async def send_mail(
    body: SendMailRequest,
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> RelayResult:
    from app.core.crypto import decrypt_secret

    repo = RelayRepository(session)
    relay = await repo.get(body.relay_id) if body.relay_id else await repo.get_default()
    if not relay:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No relay configured")

    recipient = str(body.to)
    result = await relay_service.send_composed(
        host=relay.host,
        port=relay.port,
        username=relay.username,
        password=decrypt_secret(relay.password_enc),
        encryption=relay.encryption,
        provider=relay.provider,
        sender=relay.sender,
        recipient=recipient,
        subject=body.subject,
        body=body.body,
        timeout=relay.timeout,
        api_key=decrypt_secret(getattr(relay, "api_key_enc", "") or ""),
    )
    session.add(
        RelayLog(
            message_id=None,
            relay_name=relay.name,
            recipient=recipient,
            success=result.ok,
            detail=result.detail[:500],
            attempts=result.attempts,
        )
    )
    await session.commit()
    await record_audit(
        session,
        user=user,
        action="relay.send",
        resource="relay",
        detail={"relay": relay.name, "to": recipient, "ok": result.ok},
        ip_address=client_ip(request),
    )
    return result


@router.post("/{relay_id}/test", response_model=RelayResult)
async def test_saved(
    relay_id: int, _: User = Depends(require_admin), session: AsyncSession = Depends(get_session)
) -> RelayResult:
    from app.core.crypto import decrypt_secret

    relay = await RelayRepository(session).get(relay_id)
    if not relay:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Relay not found")
    if relay.provider == "http":
        configured = bool(
            decrypt_secret(getattr(relay, "api_key_enc", "") or "") or relay_service.RESEND_API_KEY
        )
        return RelayResult(
            ok=configured,
            detail="Resend API key configured" if configured else "RESEND_API_KEY not configured",
        )
    return await relay_service.test_connection(
        host=relay.host,
        port=relay.port,
        username=relay.username,
        password=decrypt_secret(relay.password_enc),
        encryption=relay.encryption,
        timeout=relay.timeout,
    )


@router.post("/{relay_id}/send-test", response_model=RelayResult)
async def send_test(
    relay_id: int,
    to: str,
    _: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> RelayResult:
    from app.core.crypto import decrypt_secret

    relay = await RelayRepository(session).get(relay_id)
    if not relay:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Relay not found")
    result = await relay_service.send_test_email(
        host=relay.host,
        port=relay.port,
        username=relay.username,
        password=decrypt_secret(relay.password_enc),
        encryption=relay.encryption,
        provider=relay.provider,
        sender=relay.sender,
        recipient=to,
        timeout=relay.timeout,
        api_key=decrypt_secret(getattr(relay, "api_key_enc", "") or ""),
    )
    session.add(
        RelayLog(
            message_id=None,
            relay_name=relay.name,
            recipient=to,
            success=result.ok,
            detail=result.detail[:500],
            attempts=result.attempts,
        )
    )
    await session.commit()
    return result
