from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import client_ip, require_superadmin
from app.core.security import hash_password
from app.db.session import get_session
from app.models.user import User
from app.repositories.user_repo import UserRepository
from app.schemas.auth import UserCreate, UserOut, UserUpdate
from app.services.audit_service import record_audit
from app.services.auth_service import revoke_all_for_user

router = APIRouter(prefix="/users", tags=["users"])

_VALID_ROLES = {"superadmin", "admin", "viewer"}


async def _superadmin_count(session: AsyncSession) -> int:
    return int(
        await session.scalar(
            select(func.count()).select_from(User).where(
                User.role == "superadmin", User.is_active.is_(True)
            )
        )
        or 0
    )


@router.get("", response_model=list[UserOut])
async def list_users(
    _: User = Depends(require_superadmin), session: AsyncSession = Depends(get_session)
) -> list[UserOut]:
    users, _total = await UserRepository(session).list(0, 200)
    return [UserOut.model_validate(u) for u in users]


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def create_user(
    body: UserCreate,
    request: Request,
    actor: User = Depends(require_superadmin),
    session: AsyncSession = Depends(get_session),
) -> UserOut:
    repo = UserRepository(session)
    if await repo.by_email(body.email):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    user = await repo.create(
        email=body.email,
        hashed_password=hash_password(body.password),
        role=body.role,
        full_name=body.full_name,
    )
    await record_audit(
        session,
        user=actor,
        action="user.create",
        resource="user",
        detail={"id": user.id, "role": user.role},
        ip_address=client_ip(request),
    )
    return UserOut.model_validate(user)


@router.patch("/{user_id}", response_model=UserOut)
async def update_user(
    user_id: int,
    body: UserUpdate,
    request: Request,
    actor: User = Depends(require_superadmin),
    session: AsyncSession = Depends(get_session),
) -> UserOut:
    user = await UserRepository(session).get(user_id)
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")

    if body.role and body.role != user.role and user.role == "superadmin":
        if await _superadmin_count(session) <= 1:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot demote the last super-admin")

    if body.full_name is not None:
        user.full_name = body.full_name
    if body.role is not None and body.role in _VALID_ROLES:
        user.role = body.role
    if body.is_active is not None:
        if not body.is_active and user.id == actor.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot disable your own account")
        user.is_active = body.is_active
        if not body.is_active:
            await revoke_all_for_user(session, user.id)
    if body.password:
        user.hashed_password = hash_password(body.password)
        await revoke_all_for_user(session, user.id)

    await session.commit()
    await session.refresh(user)
    await record_audit(
        session,
        user=actor,
        action="user.update",
        resource="user",
        detail={"id": user.id, "role": user.role, "active": user.is_active},
        ip_address=client_ip(request),
    )
    return UserOut.model_validate(user)


@router.delete("/{user_id}")
async def delete_user(
    user_id: int,
    request: Request,
    actor: User = Depends(require_superadmin),
    session: AsyncSession = Depends(get_session),
) -> dict[str, bool]:
    user = await UserRepository(session).get(user_id)
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    if user.id == actor.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot delete your own account")
    if user.role == "superadmin" and await _superadmin_count(session) <= 1:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot delete the last super-admin")
    await UserRepository(session).delete(user)
    await record_audit(
        session,
        user=actor,
        action="user.delete",
        resource="user",
        detail={"id": user_id},
        ip_address=client_ip(request),
    )
    return {"ok": True}
