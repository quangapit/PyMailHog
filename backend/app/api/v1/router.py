from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import audit, auth, events, health, messages, relay, settings, smtp, stats, users

router = APIRouter()
router.include_router(health.router)
router.include_router(auth.router)
router.include_router(stats.router)
router.include_router(messages.router)
router.include_router(events.router)
router.include_router(smtp.router)
router.include_router(relay.router)
router.include_router(users.router)
router.include_router(audit.router)
router.include_router(settings.router)
