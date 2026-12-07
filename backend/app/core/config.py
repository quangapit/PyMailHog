from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration, loaded from environment variables / .env."""

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore", case_sensitive=False
    )

    #pymailhog__app
    app_name: str = "PyMailHog"
    environment: Literal["development", "production", "test"] = "development"
    debug: bool = False
    hostname: str = "pymailhog"
    api_host: str = "0.0.0.0"
    api_port: int = 8000

    # database: always one local SQLite file. DATABASE_URL is not read.
    # Default: backend/db.db, independent of the current working directory.
    db_path: str = str(Path(__file__).resolve().parents[2] / "db.db")

    # security
    secret_key: str = "CHANGE_ME_INSECURE_DEV_KEY"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7
    jwt_algorithm: str = "HS256"
    # Fernet key (base64, 32 bytes) used to encrypt SMTP passwords at rest.
    encryption_key: str = ""

    # bootstrap super admin (created on first start if no users exist)
    admin_email: str = "admin@pymailhog.dev"
    admin_password: str = "admin"

    # storage
    storage_backend: Literal["sql", "memory", "file"] = "sql"
    storage_path: str = "./data/mail"
    retention_days: int = 0  # 0 = keep forever

    # SMTP receive server
    smtp_enabled: bool = True
    smtp_host: str = "0.0.0.0"
    smtp_port: int = 1025
    smtp_auth_required: bool = False
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_max_message_size: int = 25 * 1024 * 1024  # 25 MiB
    smtp_max_connections: int = 200
    smtp_timeout: int = 60
    smtp_starttls: bool = False
    smtp_tls_cert: str = ""
    smtp_tls_key: str = ""

    # CORS: comma separated allowlist. Empty disables cross-origin.
    cors_origins: str = ""

    # rate limiting (per client IP, per window)
    rate_limit_requests: int = 300
    rate_limit_window_seconds: int = 60
    rate_limit_enabled: bool = True

    # redis (optional: realtime fan-out + cache). Empty = in-process only.
    redis_url: str = ""

    # logging
    log_level: str = "INFO"
    log_json: bool = False

    @field_validator("cors_origins")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()

    @property
    def db_file(self) -> Path:
        return Path(self.db_path).expanduser().resolve()

    @property
    def database_url(self) -> str:
        return f"sqlite+aiosqlite:///{self.db_file.as_posix()}"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    def validate_production(self) -> None:
        """Refuse to start production with insecure defaults."""
        if not self.is_production:
            return
        problems = []
        if self.secret_key == "CHANGE_ME_INSECURE_DEV_KEY" or len(self.secret_key) < 32:
            problems.append("SECRET_KEY must be set to a random string >= 32 chars")
        if not self.encryption_key:
            problems.append("ENCRYPTION_KEY must be set for encrypting SMTP passwords")
        if self.admin_password == "admin":
            problems.append("ADMIN_PASSWORD must be changed from the default")
        if problems:
            raise RuntimeError("Insecure production configuration: " + "; ".join(problems))


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
