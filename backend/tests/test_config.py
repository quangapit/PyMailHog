from __future__ import annotations

from pathlib import Path

from app.core.config import Settings


def test_database_is_a_local_sqlite_file(tmp_path: Path) -> None:
    target = tmp_path / "db.db"
    config = Settings(db_path=str(target))
    assert config.db_file == target.resolve()
    assert config.database_url.startswith("sqlite+aiosqlite:///")
    assert config.database_url.endswith("/db.db")


def test_database_url_env_is_ignored(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://user:pass@example/db")
    config = Settings(db_path=str(tmp_path / "db.db"))
    assert config.database_url.startswith("sqlite+aiosqlite:///")
