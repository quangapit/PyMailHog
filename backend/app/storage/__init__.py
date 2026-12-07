from __future__ import annotations

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.storage.base import (
    AttachmentMeta,
    MessageQuery,
    MessageRecord,
    StorageProvider,
    StorageStats,
)
from app.storage.file import FileStorage
from app.storage.memory import MemoryStorage
from app.storage.sql import SQLStorage

_storage: StorageProvider | None = None


def build_storage() -> StorageProvider:
    backend = settings.storage_backend
    if backend == "memory":
        return MemoryStorage()
    if backend == "file":
        return FileStorage(settings.storage_path)
    return SQLStorage(AsyncSessionLocal)


def get_storage() -> StorageProvider:
    global _storage
    if _storage is None:
        _storage = build_storage()
    return _storage


async def init_storage() -> StorageProvider:
    storage = get_storage()
    await storage.init()
    return storage


__all__ = [
    "AttachmentMeta",
    "MessageQuery",
    "MessageRecord",
    "StorageProvider",
    "StorageStats",
    "build_storage",
    "get_storage",
    "init_storage",
]
