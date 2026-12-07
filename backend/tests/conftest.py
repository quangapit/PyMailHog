from __future__ import annotations

import os
from pathlib import Path

# Environment must be set before importing the app (Settings reads env at import).
os.environ["DB_PATH"] = str(Path(__file__).resolve().parent / "_test.db")
os.environ["STORAGE_BACKEND"] = "sql"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["ENVIRONMENT"] = "test"
os.environ["SECRET_KEY"] = "test-secret-key-0123456789-0123456789"
os.environ["ADMIN_EMAIL"] = "admin@pymailhog.dev"
os.environ["ADMIN_PASSWORD"] = "test-password-123"
os.environ["SMTP_PORT"] = "2525"
os.environ["SMTP_ENABLED"] = "true"
os.environ["LOG_LEVEL"] = "WARNING"

import httpx  # noqa: E402
import pytest  # noqa: E402
import pytest_asyncio  # noqa: E402

from app.db.session import AsyncSessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402
from app.services.auth_service import ensure_bootstrap_admin  # noqa: E402
from app.smtp.server import smtp_controller  # noqa: E402
from app.storage import get_storage  # noqa: E402

ADMIN_EMAIL = os.environ["ADMIN_EMAIL"]
ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]


@pytest_asyncio.fixture(scope="session", autouse=True)
async def _database():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as session:
        await ensure_bootstrap_admin(session)
    yield
    await engine.dispose()


@pytest_asyncio.fixture(autouse=True)
async def _clean_messages():
    storage = get_storage()
    await storage.delete_all()
    yield


@pytest_asyncio.fixture
async def client():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


@pytest_asyncio.fixture
async def admin_token(client) -> str:
    resp = await client.post(
        "/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


@pytest_asyncio.fixture
async def auth_headers(admin_token) -> dict[str, str]:
    return {"Authorization": f"Bearer {admin_token}"}


@pytest_asyncio.fixture
async def smtp_server():
    started = await smtp_controller.start()
    assert started, "SMTP server failed to start"
    try:
        yield smtp_controller
    finally:
        await smtp_controller.stop()
