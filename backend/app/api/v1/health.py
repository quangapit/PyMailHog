from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app import __version__
from app.db.session import get_session
from app.schemas.stats import StatusResponse
from app.services.stats_service import service_status

router = APIRouter(prefix="/health", tags=["health"])


@router.get("", response_model=StatusResponse)
async def health(session: AsyncSession = Depends(get_session)) -> StatusResponse:
    services = await service_status(session)
    overall = "up" if all(s.status in {"up", "disabled"} for s in services) else "degraded"
    return StatusResponse(
        status=overall,
        timestamp=datetime.now(timezone.utc),
        version=__version__,
        services={s.name: s.status for s in services},
    )
