from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class AttachmentMeta(BaseModel):
    """Metadata for one MIME attachment. Content is re-extracted from the raw message."""

    index: int
    filename: str
    content_type: str
    size: int
    is_inline: bool = False


class MessageRecord(BaseModel):
    """Backend-agnostic representation of a stored message."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    message_id: str | None = None
    from_addr: str = ""
    from_name: str = ""
    to_addrs: list[str] = Field(default_factory=list)
    cc: list[str] = Field(default_factory=list)
    bcc: list[str] = Field(default_factory=list)
    reply_to: str | None = None
    subject: str = ""
    date: datetime
    size: int = 0
    raw: str = ""
    headers: dict[str, list[str]] = Field(default_factory=dict)
    text: str | None = None
    html: str | None = None
    content_type: str | None = None
    is_read: bool = False
    is_error: bool = False
    is_forwarded: bool = False
    has_attachments: bool = False
    attachments: list[AttachmentMeta] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class MessageQuery(BaseModel):
    """Filters for listing messages."""

    start: int = 0
    limit: int = 50
    search: str | None = None
    from_addr: str | None = None
    to_addr: str | None = None
    subject: str | None = None
    since: datetime | None = None
    until: datetime | None = None
    has_attachment: bool | None = None
    is_read: bool | None = None
    is_error: bool | None = None
    sort: Literal["date_desc", "date_asc"] = "date_desc"


class StorageStats(BaseModel):
    total: int = 0
    unread: int = 0
    read: int = 0
    errors: int = 0
    forwarded: int = 0
    with_attachments: int = 0
    today: int = 0


class StorageProvider(ABC):
    """Interface every message storage backend must implement."""

    @abstractmethod
    async def init(self) -> None:
        """Prepare the backend (create tables/profiles, ensure directories)."""

    @abstractmethod
    async def store(self, record: MessageRecord) -> str:
        """Persist a message and return its id."""

    @abstractmethod
    async def get(self, message_id: str) -> MessageRecord | None:
        """Load a message by id, or None if missing."""

    @abstractmethod
    async def query(self, q: MessageQuery) -> tuple[list[MessageRecord], int]:
        """Return a filtered/sorted page and the total matching count."""

    @abstractmethod
    async def search(self, kind: str, query: str, start: int, limit: int) -> tuple[list[MessageRecord], int]:
        """MailHog-compatible search: kind is from|to|containing."""

    @abstractmethod
    async def count(self) -> int:
        """Total number of stored messages."""

    @abstractmethod
    async def delete_one(self, message_id: str) -> bool:
        """Delete one message. Returns True if it existed."""

    @abstractmethod
    async def delete_all(self) -> int:
        """Delete every message, returning the deleted count."""

    @abstractmethod
    async def update(self, message_id: str, fields: dict[str, Any]) -> bool:
        """Update mutable fields (is_read, is_error, is_forwarded)."""

    @abstractmethod
    async def stats(self) -> StorageStats:
        """Aggregate counts for the dashboard."""

    @abstractmethod
    async def cleanup(self, older_than: datetime) -> int:
        """Delete messages older than the given instant, returning the count."""
