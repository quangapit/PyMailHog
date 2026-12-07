from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.db.session import get_session
from app.models.user import User
from app.repositories.audit_repo import AuditRepository
from app.schemas.auth import AuditLogOut
from app.schemas.common import Page

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get("", response_model=Page[AuditLogOut])
async def list_audit(
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    _: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> Page[AuditLogOut]:
    rows, total = await AuditRepository(session).list(offset, limit)
    return Page[AuditLogOut].build(
        [AuditLogOut.model_validate(r) for r in rows], total, offset, limit
    )
