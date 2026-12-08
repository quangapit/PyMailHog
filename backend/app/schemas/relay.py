from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

Encryption = Literal["none", "starttls", "ssl"]
Provider = Literal["smtp", "http"]


class RelayConfigIn(BaseModel):
    name: str = Field(min_length=1, max_length=128)
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(ge=1, le=65535)
    username: str = ""
    password: str = ""
    # Resend API key for provider == "http"; blank keeps the stored key (or env fallback).
    api_key: str = Field(default="", max_length=512)
    encryption: Encryption = "starttls"
    provider: Provider = "smtp"
    sender: EmailStr = "noreply@pymailhog.dev"
    timeout: int = Field(default=30, ge=1, le=300)
    is_default: bool = False


class RelayConfigOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    host: str
    port: int
    username: str
    encryption: str
    provider: str
    sender: str
    timeout: int
    is_default: bool
    has_password: bool
    has_api_key: bool = False
    created_at: datetime | None = None


class RelayTestRequest(BaseModel):
    host: str
    port: int = Field(ge=1, le=65535)
    username: str = ""
    password: str = ""
    encryption: Encryption = "starttls"
    timeout: int = Field(default=10, ge=1, le=120)


class SendMailRequest(BaseModel):
    relay_id: int | None = None
    to: EmailStr
    subject: str = Field(default="", max_length=255)
    body: str = ""


class ReleaseRequest(BaseModel):
    relay_id: int | None = None
    to: EmailStr | None = None


class RelayResult(BaseModel):
    ok: bool
    detail: str
    attempts: int = 0


class RelayLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    message_id: str | None
    relay_name: str
    recipient: str
    success: bool
    detail: str
    attempts: int
    created_at: datetime
