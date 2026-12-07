from __future__ import annotations

from collections.abc import Callable

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.security import decode_token
from app.db.session import AsyncSessionLocal
from app.models.user import User

_bearer = HTTPBearer(auto_error=False)
ROLE_RANK = {"viewer": 0, "admin": 1, "superadmin": 2}


async def _load_user(token: str) -> User:
    try:
        payload = decode_token(token)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from exc
    if payload.get("type") != "access":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token type")
    async with AsyncSessionLocal() as session:
        user = await session.get(User, int(payload["sub"]))
        if not user or not user.is_active:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found or disabled")
        session.expunge(user)
        return user


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> User:
    token = credentials.credentials if credentials else None
    if not token:
        # EventSource/browser fallbacks; still validated the same way.
        token = request.query_params.get("token") or request.cookies.get("access_token")
    if not token:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return await _load_user(token)


def require_role(min_role: str) -> Callable[..., object]:
    required = ROLE_RANK[min_role]

    async def dependency(user: User = Depends(get_current_user)) -> User:
        if ROLE_RANK.get(user.role, -1) < required:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
        return user

    return dependency


require_viewer = get_current_user
require_admin = require_role("admin")
require_superadmin = require_role("superadmin")


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else ""
