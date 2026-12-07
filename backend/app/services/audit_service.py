from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.repositories.audit_repo import AuditRepository


async def record_audit(
    session: AsyncSession,
    *,
    user: User | None,
    action: str,
    resource: str = "",
    detail: dict[str, Any] | None = None,
    ip_address: str = "",
) -> None:
    """Persist an audit entry. Never logs secrets (callers pass safe detail only)."""
    await AuditRepository(session).create(
        user_id=user.id if user else None,
        actor_email=user.email if user else "anonymous",
        action=action,
        resource=resource,
        detail=detail,
        ip_address=ip_address,
    )
