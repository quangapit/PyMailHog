from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class StatusItem(BaseModel):
    name: str
    status: str  # "up" | "down" | "degraded"
    detail: str = ""


class DashboardStats(BaseModel):
    total: int = 0
    today: int = 0
    unread: int = 0
    read: int = 0
    errors: int = 0
    forwarded: int = 0
    with_attachments: int = 0
    services: list[StatusItem] = Field(default_factory=list)


class TimeseriesPoint(BaseModel):
    bucket: str
    count: int


class TimeseriesResponse(BaseModel):
    granularity: str
    points: list[TimeseriesPoint]


class StatusResponse(BaseModel):
    status: str
    timestamp: datetime
    version: str
    services: dict[str, str]
