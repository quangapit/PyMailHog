from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import get_logger
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    new_jti,
    verify_password,
)
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.repositories.user_repo import UserRepository
from app.schemas.auth import TokenResponse, UserOut

log = get_logger(__name__)


class AuthError(Exception):
    """Raised for authentication failures; mapped to HTTP 401 by the API layer."""


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


async def ensure_bootstrap_admin(session: AsyncSession) -> None:
    """Create the initial super-admin and a default viewer if the user table is empty."""
    repo = UserRepository(session)
    if await repo.count() > 0:
        return
    await repo.create(
        email=settings.admin_email,
        hashed_password=hash_password(settings.admin_password),
        role="superadmin",
        full_name="Administrator",
    )
    await repo.create(
        email="user@pymailhog.dev",
        hashed_password=hash_password("user"),
        role="viewer",
        full_name="User",
    )
    log.warning("Created bootstrap super-admin %s (change the password!)", settings.admin_email)
    log.warning("Created default viewer user@pymailhog.dev / user (change the password!)")


async def authenticate(session: AsyncSession, email: str, password: str) -> User:
    user = await UserRepository(session).by_email(email)
    if not user or not user.is_active or not verify_password(password, user.hashed_password):
        raise AuthError("Invalid email or password")
    user.last_login_at = datetime.now(timezone.utc)
    await session.commit()
    return user


async def issue_tokens(session: AsyncSession, user: User) -> TokenResponse:
    now = datetime.now(timezone.utc)
    jti = new_jti()
    session.add(
        RefreshToken(
            jti=jti,
            user_id=user.id,
            expires_at=now + timedelta(days=settings.refresh_token_expire_days),
            revoked=False,
            created_at=now,
        )
    )
    await session.commit()
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role),
        refresh_token=create_refresh_token(str(user.id), jti),
        expires_in=settings.access_token_expire_minutes * 60,
        user=UserOut.model_validate(user),
    )


async def refresh_tokens(session: AsyncSession, refresh_token: str) -> TokenResponse:
    try:
        payload = decode_token(refresh_token)
    except Exception as exc:  # noqa: BLE001
        raise AuthError("Invalid refresh token") from exc
    if payload.get("type") != "refresh":
        raise AuthError("Invalid token type")

    row = await session.get(RefreshToken, payload.get("jti"))
    if not row or row.revoked or _aware(row.expires_at) < datetime.now(timezone.utc):
        raise AuthError("Refresh token expired or revoked")

    user = await session.get(User, int(payload["sub"]))
    if not user or not user.is_active:
        raise AuthError("User not found")

    # Rotate: revoke the presented token before issuing a new pair.
    row.revoked = True
    await session.commit()
    return await issue_tokens(session, user)


async def revoke_refresh_token(session: AsyncSession, refresh_token: str) -> None:
    try:
        payload = decode_token(refresh_token)
    except Exception:  # noqa: BLE001 - logout is best-effort
        return
    row = await session.get(RefreshToken, payload.get("jti"))
    if row and not row.revoked:
        row.revoked = True
        await session.commit()


async def revoke_all_for_user(session: AsyncSession, user_id: int) -> None:
    rows = (
        await session.scalars(
            select(RefreshToken).where(
                RefreshToken.user_id == user_id, RefreshToken.revoked.is_(False)
            )
        )
    ).all()
    for row in rows:
        row.revoked = True
    await session.commit()


async def change_password(session: AsyncSession, user: User, current: str, new: str) -> None:
    db_user = await session.get(User, user.id)
    if not db_user:
        raise AuthError("User not found")
    if not verify_password(current, db_user.hashed_password):
        raise AuthError("Current password is incorrect")
    db_user.hashed_password = hash_password(new)
    await session.commit()
    await revoke_all_for_user(session, db_user.id)
