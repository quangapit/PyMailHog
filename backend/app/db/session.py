from __future__ import annotations

from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings

settings.db_file.parent.mkdir(parents=True, exist_ok=True)

_engine_kwargs: dict = {"echo": False, "future": True, "pool_pre_ping": True}
if settings.database_url.startswith("sqlite"):
    # SQLite + async needs a fresh connection per loop/task; pooling across event
    # loops (e.g. in tests) raises "attached to a different loop".
    _engine_kwargs["poolclass"] = NullPool

engine = create_async_engine(settings.database_url, **_engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    bind=engine, class_=AsyncSession, expire_on_commit=False, autoflush=False
)


async def get_session() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency that yields a database session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
