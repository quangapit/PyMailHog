from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_viewer
from app.db.session import get_session
from app.models.user import User
from app.schemas.stats import DashboardStats, TimeseriesResponse
from app.services import stats_service
from app.storage import get_storage

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("", response_model=DashboardStats)
async def dashboard(
    _: User = Depends(require_viewer),
    session: AsyncSession = Depends(get_session),
) -> DashboardStats:
    return await stats_service.dashboard(get_storage(), session)


@router.get("/timeseries", response_model=TimeseriesResponse)
async def timeseries(
    granularity: str = Query("day", pattern="^(hour|day|month)$"),
    points: int = Query(7, ge=1, le=90),
    _: User = Depends(require_viewer),
) -> TimeseriesResponse:
    return await stats_service.timeseries(get_storage(), granularity, points)
