from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import client_ip, require_admin, require_viewer
from app.db.session import get_session
from app.models.user import User
from app.schemas.settings import RuntimeSettingsIn, RuntimeSettingsOut
from app.services import settings_service
from app.services.audit_service import record_audit

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("", response_model=RuntimeSettingsOut)
async def read_settings(_: User = Depends(require_viewer)) -> RuntimeSettingsOut:
    return settings_service.to_out()


@router.patch("", response_model=RuntimeSettingsOut)
async def update_settings(
    body: RuntimeSettingsIn,
    request: Request,
    user: User = Depends(require_admin),
    session: AsyncSession = Depends(get_session),
) -> RuntimeSettingsOut:
    result = await settings_service.update_overrides(session, body)
    await record_audit(
        session,
        user=user,
        action="settings.update",
        resource="settings",
        detail=body.model_dump(exclude_none=True),
        ip_address=client_ip(request),
    )
    return result
