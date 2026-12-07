from __future__ import annotations

from pydantic import BaseModel, Field


class RuntimeSettingsIn(BaseModel):
    retention_days: int | None = Field(default=None, ge=0, le=3650)
    smtp_max_message_size: int | None = Field(default=None, ge=1024)
    api_rate_limit_requests: int | None = Field(default=None, ge=0)
    smtp_host: str | None = None
    smtp_port: int | None = Field(default=None, ge=1, le=65535)
    smtp_auth_required: bool | None = None
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_starttls: bool | None = None


class RuntimeSettingsOut(BaseModel):
    retention_days: int
    storage_backend: str
    smtp_host: str
    smtp_port: int
    smtp_auth_required: bool
    smtp_max_message_size: int
    rate_limit_requests: int
    environment: str
    smtp_username: str | None = None
    has_smtp_password: bool = False
    smtp_starttls: bool = False
