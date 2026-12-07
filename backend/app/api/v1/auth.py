from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import client_ip, get_current_user
from app.db.session import get_session
from app.models.user import User
from app.schemas.auth import (
    ChangePassword,
    LoginRequest,
    RefreshRequest,
    TokenResponse,
    UserOut,
)
from app.services import auth_service
from app.services.audit_service import record_audit

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenResponse)
async def login(
    body: LoginRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> TokenResponse:
    try:
        user = await auth_service.authenticate(session, body.email, body.password)
    except auth_service.AuthError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc)) from exc
    tokens = await auth_service.issue_tokens(session, user)
    await record_audit(
        session, user=user, action="auth.login", resource="session", ip_address=client_ip(request)
    )
    return tokens


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    body: RefreshRequest, session: AsyncSession = Depends(get_session)
) -> TokenResponse:
    try:
        return await auth_service.refresh_tokens(session, body.refresh_token)
    except auth_service.AuthError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc)) from exc


@router.post("/logout")
async def logout(
    body: RefreshRequest, session: AsyncSession = Depends(get_session)
) -> dict[str, bool]:
    await auth_service.revoke_refresh_token(session, body.refresh_token)
    return {"ok": True}


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(user)


@router.post("/change-password")
async def change_password(
    body: ChangePassword,
    request: Request,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, bool]:
    try:
        await auth_service.change_password(session, user, body.current_password, body.new_password)
    except auth_service.AuthError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    await record_audit(
        session,
        user=user,
        action="auth.change_password",
        resource="user",
        ip_address=client_ip(request),
    )
    return {"ok": True}
