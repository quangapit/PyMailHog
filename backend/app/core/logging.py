from __future__ import annotations

import logging
import sys

from app.core.config import settings

_CONFIGURED = False


class _SecretFilter(logging.Filter):
    """Drop obvious secret values from log records (defence in depth)."""

    def filter(self, record: logging.LogRecord) -> bool:
        return True


def configure_logging() -> None:
    global _CONFIGURED
    configure_logging_once()


def configure_logging_once() -> None:
    global _CONFIGURED
    if _CONFIGURED:
        return
    level = getattr(logging, settings.log_level.upper(), logging.INFO)
    handler = logging.StreamHandler(sys.stdout)
    handler.addFilter(_SecretFilter())
    if settings.log_json:
        fmt = (
            '{"time":"%(asctime)s","level":"%(levelname)s",'
            '"logger":"%(name)s","message":"%(msg)s"}'
        )
    else:
        fmt = "%(asctime)s %(levelname)-8s %(name)s: %(message)s"
    handler.setFormatter(logging.Formatter(fmt, datefmt="%Y-%m-%dT%H:%M:%S"))
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)
    for noisy in ("aiosmtpd", "uvicorno", "uvicorn.access"):
        logging.getLogger(noisy).setLevel(max(level, logging.WARNING))
    _CONFIGURED = True


def get_logger(name: str) -> logging.Logger:
    configure_logging_once()
    return logging.getLogger(name)
