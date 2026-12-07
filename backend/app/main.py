from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import BaseHTTPMiddleware
from pathlib import Path

from app import __version__
from app.api.v1.router import router as v1_router
from app.api.v2 import router as v2_router
from app.core.config import settings
from app.core.logging import configure_logging_once, get_logger
from app.db.session import AsyncSessionLocal, engine
from app.models import Base
from app.services.auth_service import ensure_bootstrap_admin
from app.services.settings_service import apply_overrides
from app.smtp.server import smtp_controller
from app.storage import init_storage
from app.workers.retention import retention_loop

log = get_logger(__name__)
_retention_task: asyncio.Task | None = None


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Simple in-process sliding-window rate limiter keyed by client IP."""

    # shortcut: per-process only, not shared across workers; use Redis when scaling out.

    def __init__(self, app) -> None:
        super().__init__(app)
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        if (
            not settings.rate_limit_enabled
            or settings.rate_limit_requests <= 0
            or request.method == "OPTIONS"
            or request.url.path in {"/api/v1/health", "/health"}
        ):
            return await call_next(request)

        ip = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
        ip = ip or (request.client.host if request.client else "unknown")
        now = time.monotonic()
        window = settings.rate_limit_window_seconds
        hits = self._hits[ip]
        while hits and now - hits[0] > window:
            hits.popleft()
        if len(hits) >= settings.rate_limit_requests:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded"},
                headers={"Retry-After": str(window)},
            )
        hits.append(now)
        if len(self._hits) > 10000:
            self._hits.clear()
        return await call_next(request)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await startup()
    try:
        yield
    finally:
        await shutdown()


async def startup() -> None:
    configure_logging_once()
    settings.validate_production()

    if settings.storage_backend == "sql" and not settings.is_production:
        # Dev/test convenience; production runs `alembic upgrade head` at startup.
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    await init_storage()

    async with AsyncSessionLocal() as session:
        await apply_overrides(session)
        await ensure_bootstrap_admin(session)

    await smtp_controller.start()

    from app.storage import get_storage

    global _retention_task
    _retention_task = asyncio.create_task(retention_loop(get_storage()))
    log.info("PyMailHog started (env=%s, storage=%s)", settings.environment, settings.storage_backend)


async def shutdown() -> None:
    global _retention_task
    if _retention_task:
        _retention_task.cancel()
        with suppress(asyncio.CancelledError):
            await _retention_task
        _retention_task = None
    await smtp_controller.stop()
    await engine.dispose()
    log.info("PyMailHog stopped")


def create_app() -> FastAPI:
    app = FastAPI(
        title="PyMailHog",
        description="Python mail testing platform: SMTP capture, inbox, MIME API and relay.",
        version=__version__,
        lifespan=lifespan,
    )

    if settings.cors_origin_list:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origin_list,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type"],
        )
    app.add_middleware(RateLimitMiddleware)

    app.include_router(v1_router, prefix="/api/v1")
    app.include_router(v2_router, prefix="/api/v2")

    # Serve built frontend (React) so the login/control panel is reachable at /
    frontend_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if frontend_dist.is_dir():
        app.mount(
            "/assets",
            StaticFiles(directory=str(frontend_dist / "assets")),
            name="assets",
        )

    @app.get("/", tags=["meta"])
    async def root() -> dict[str, str]:
        if frontend_dist.is_dir():
            return FileResponse(str(frontend_dist / "index.html"))
        return {"name": settings.app_name, "version": __version__, "docs": "/docs"}

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        """Serve index.html for all non-API routes (SPA fallback)."""
        if full_path.startswith("api/") or full_path in {
            "docs",
            "openapi.json",
            "docs/oauth2-redirect",
        }:
            raise HTTPException(status_code=404)
        if frontend_dist.is_dir():
            return FileResponse(str(frontend_dist / "index.html"))
        raise HTTPException(status_code=404, detail="Frontend not built")

    return app


app = create_app()
