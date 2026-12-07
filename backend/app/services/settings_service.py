from __future__ import annotations

from app.core.config import settings as app_settings
from app.models.setting import Setting
from app.schemas.settings import RuntimeSettingsIn, RuntimeSettingsOut


def to_out() -> RuntimeSettingsOut:
    return RuntimeSettingsOut(
        retention_days=app_settings.retention_days,
        storage_backend=app_settings.storage_backend,
        smtp_host=app_settings.smtp_host,
        smtp_port=app_settings.smtp_port,
        smtp_auth_required=app_settings.smtp_auth_required,
        smtp_max_message_size=app_settings.smtp_max_message_size,
        rate_limit_requests=app_settings.rate_limit_requests,
        environment=app_settings.environment,
    )


_APPLIERS = {
    "retention_days": ("retention_days", int),
    "smtp_max_message_size": ("smtp_max_message_size", int),
    "rate_limit_requests": ("rate_limit_requests", int),
}


async def apply_overrides(session) -> None:
    """Load persisted runtime settings and apply them to the settings object."""
    for key in list(_APPLIERS):
        row = await session.get(Setting, key)
        if row is not None and row.value is not None:
            attr, caster = _APPLIERS[key]
            setattr(app_settings, attr, caster(row.value))


async def update_overrides(session, body: RuntimeSettingsIn) -> RuntimeSettingsOut:
    for key, value in body.model_dump(exclude_none=True).items():
        if key not in _APPLIERS:
            continue
        row = await session.get(Setting, key)
        if row is None:
            session.add(Setting(key=key, value=value))
        else:
            row.value = value
        attr, caster = _APPLIERS[key]
        setattr(app_settings, attr, caster(value))
    await session.commit()
    return to_out()
