from __future__ import annotations

from sqlalchemy import Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class RelayConfig(Base, TimestampMixin):
    __tablename__ = "relay_configs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    host: Mapped[str] = mapped_column(String(255), nullable=False)
    port: Mapped[int] = mapped_column(Integer, nullable=False)
    username: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    password_enc: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # Encrypted Resend API key used when provider == "http" (blank = env RESEND_API_KEY).
    api_key_enc: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # none | starttls | ssl
    encryption: Mapped[str] = mapped_column(String(16), default="starttls", nullable=False)
    # smtp | http
    provider: Mapped[str] = mapped_column(String(16), default="smtp", nullable=False)
    sender: Mapped[str] = mapped_column(String(255), default="noreply@pymailhog.dev", nullable=False)
    timeout: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    is_default: Mapped[bool] = mapped_column(default=False, nullable=False)
