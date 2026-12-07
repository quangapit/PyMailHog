from __future__ import annotations

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditLog


class AuditRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create(
        self,
        *,
        user_id: int | None,
        actor_email: str,
        action: str,
        resource: str = "",
        detail: dict[str, Any] | None = None,
        ip_address: str = "",
    ) -> AuditLog:
        entry = AuditLog(
            user_id=user_id,
            actor_email=actor_email,
            action=action,
            resource=resource,
            detail=detail,
            ip_address=ip_address,
        )
        self.session.add(entry)
        await self.session.commit()
        await self.session.refresh(entry)
        return entry

    async def list(self, offset: int = 0, limit: int = 50) -> tuple[list[AuditLog], int]:
        total = int(await self.session.scalar(select(func.count()).select_from(AuditLog)) or 0)
        rows = (
            await self.session.scalars(
                select(AuditLog)
                .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
                .offset(max(offset, 0))
                .limit(min(limit, 200))
            )
        ).all()
        return list(rows), total
