from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.storage.base import AttachmentMeta, MessageRecord


class AttachmentInfo(BaseModel):
    index: int
    filename: str
    content_type: str
    size: int
    is_inline: bool = False

    @classmethod
    def from_meta(cls, meta: AttachmentMeta) -> "AttachmentInfo":
        return cls(**meta.model_dump())


class MessageSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    message_id: str | None = None
    from_addr: str
    from_name: str = ""
    to_addrs: list[str] = Field(default_factory=list)
    cc: list[str] = Field(default_factory=list)
    bcc: list[str] = Field(default_factory=list)
    subject: str = ""
    date: datetime
    size: int = 0
    is_read: bool = False
    is_error: bool = False
    is_forwarded: bool = False
    has_attachments: bool = False
    attachment_count: int = 0
    content_type: str | None = None
    preview: str = ""

    @classmethod
    def from_record(cls, r: MessageRecord) -> "MessageSummary":
        preview_source = r.text or ""
        if not preview_source and r.html:
            import re

            preview_source = re.sub(r"<[^>]+>", " ", r.html)
        return cls(
            id=r.id,
            message_id=r.message_id,
            from_addr=r.from_addr,
            from_name=r.from_name,
            to_addrs=r.to_addrs,
            cc=r.cc,
            bcc=r.bcc,
            subject=r.subject,
            date=r.date,
            size=r.size,
            is_read=r.is_read,
            is_error=r.is_error,
            is_forwarded=r.is_forwarded,
            has_attachments=r.has_attachments,
            attachment_count=len(r.attachments),
            content_type=r.content_type,
            preview=" ".join(preview_source.split())[:280],
        )


class MessageDetail(MessageSummary):
    reply_to: str | None = None
    text: str | None = None
    html: str | None = None
    raw: str = ""
    headers: dict[str, list[str]] = Field(default_factory=dict)
    attachments: list[AttachmentInfo] = Field(default_factory=list)

    @classmethod
    def from_record(cls, r: MessageRecord) -> "MessageDetail":
        base = MessageSummary.from_record(r)
        return cls(
            **base.model_dump(),
            reply_to=r.reply_to,
            text=r.text,
            html=r.html,
            raw=r.raw,
            headers=r.headers,
            attachments=[AttachmentInfo.from_meta(a) for a in r.attachments],
        )


class MessageUpdate(BaseModel):
    is_read: bool | None = None
    is_error: bool | None = None


class BulkDeleteRequest(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=500)
