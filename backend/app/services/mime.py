from __future__ import annotations

import email
import email.policy
import secrets
from dataclasses import dataclass, field
from datetime import datetime, timezone
from email.message import Message as EmailMessage
from email.utils import getaddresses, parsedate_to_datetime

from app.storage.base import AttachmentMeta

_MAX_ADDRESS = 320


def new_message_id(hostname: str = "pymailhog") -> str:
    return f"{secrets.token_urlsafe(24)}@{hostname}"


def _decode(value: object) -> str:
    if value is None:
        return ""
    try:
        return str(value)
    except Exception:  # noqa: BLE001 - header decoding must never crash ingestion
        return ""


def _addresses(values: list[str]) -> list[tuple[str, str]]:
    try:
        return [(name or "", addr) for name, addr in getaddresses(values) if addr]
    except Exception:  # noqa: BLE001
        return []


def _parse_date(value: str) -> datetime:
    try:
        dt = parsedate_to_datetime(value)
        if dt is None:
            return datetime.now(timezone.utc)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except (TypeError, ValueError, OverflowError):
        return datetime.now(timezone.utc)


def _part_text(part: EmailMessage) -> str:
    try:
        content = part.get_content()
        if isinstance(content, str):
            return content
        if isinstance(content, (bytes, bytearray)):
            return bytes(content).decode("utf-8", errors="replace")
    except Exception:  # noqa: BLE001
        payload = part.get_payload(decode=True)
        if isinstance(payload, (bytes, bytearray)):
            charset = part.get_content_charset() or "utf-8"
            try:
                return bytes(payload).decode(charset, errors="replace")
            except (LookupError, ValueError):
                return bytes(payload).decode("utf-8", errors="replace")
    return ""


def _is_attachment(part: EmailMessage) -> bool:
    if part.is_multipart():
        return False
    disposition = (part.get_content_disposition() or "").lower()
    if disposition == "attachment":
        return True
    filename = part.get_filename()
    return bool(filename) and part.get_content_maintype() != "text"


def _collect_attachments(msg: EmailMessage) -> list[AttachmentMeta]:
    result: list[AttachmentMeta] = []
    for index, part in enumerate(msg.walk()):
        if not _is_attachment(part):
            continue
        payload = part.get_payload(decode=True) or b""
        result.append(
            AttachmentMeta(
                index=index,
                filename=part.get_filename() or f"attachment-{index}",
                content_type=part.get_content_type() or "application/octet-stream",
                size=len(payload),
                is_inline=(part.get_content_disposition() or "").lower() == "inline",
            )
        )
    return result


@dataclass
class ParsedEmail:
    message_id: str
    from_addr: str = ""
    from_name: str = ""
    to_addrs: list[str] = field(default_factory=list)
    cc: list[str] = field(default_factory=list)
    bcc: list[str] = field(default_factory=list)
    reply_to: str | None = None
    subject: str = ""
    date: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    size: int = 0
    headers: dict[str, list[str]] = field(default_factory=dict)
    text: str | None = None
    html: str | None = None
    content_type: str | None = None
    has_attachments: bool = False
    attachments: list[AttachmentMeta] = field(default_factory=list)
    parse_error: bool = False


def parse_email(
    raw: bytes,
    *,
    envelope_from: str = "",
    envelope_to: list[str] | None = None,
    hostname: str = "pymailhog",
) -> ParsedEmail:
    """Parse raw RFC822 bytes into a normalised :class:`ParsedEmail`.

    Never raises: malformed input yields a record flagged ``parse_error`` so the
    message is still visible in the Inbox.
    """
    envelope_to = envelope_to or []
    generated_id = new_message_id(hostname)
    parsed = ParsedEmail(message_id=generated_id, size=len(raw))

    try:
        msg = email.message_from_bytes(raw, policy=email.policy.default)
    except Exception:  # noqa: BLE001 - defensive: weird input must not drop mail
        parsed.parse_error = True
        parsed.text = raw.decode("utf-8", errors="replace")
        parsed.headers = {}
        parsed.from_addr = envelope_from
        parsed.to_addrs = list(envelope_to)
        return parsed

    try:
        headers: dict[str, list[str]] = {}
        for key, value in msg.items():
            headers.setdefault(str(key), []).append(_decode(value))
        parsed.headers = headers

        parsed.message_id = _decode(msg.get("Message-ID")) or generated_id
        parsed.subject = _decode(msg.get("Subject"))

        from_pairs = _addresses([_decode(msg.get("From"))])
        if from_pairs:
            parsed.from_name, parsed.from_addr = from_pairs[0]
        parsed.from_addr = parsed.from_addr or envelope_from

        to_pairs = _addresses([_decode(msg.get("To"))])
        parsed.to_addrs = [addr for _, addr in to_pairs] or list(envelope_to)

        parsed.cc = [addr for _, addr in _addresses([_decode(msg.get("Cc"))])]
        parsed.bcc = [addr for _, addr in _addresses([_decode(msg.get("Bcc"))])]
        parsed.reply_to = _decode(msg.get("Reply-To")) or None

        parsed.date = _parse_date(_decode(msg.get("Date")))
        parsed.content_type = msg.get_content_type()

        plain_part = msg.get_body(preferencelist=("plain",))
        html_part = msg.get_body(preferencelist=("html",))
        if plain_part is not None:
            parsed.text = _part_text(plain_part)
        if html_part is not None:
            parsed.html = _part_text(html_part)

        parsed.attachments = _collect_attachments(msg)
        parsed.has_attachments = bool(parsed.attachments)
    except Exception:  # noqa: BLE001
        parsed.parse_error = True

    return parsed


def extract_attachment(raw: bytes, index: int) -> tuple[str, str, bytes] | None:
    """Return (filename, content_type, bytes) for the attachment at walk index."""
    try:
        msg = email.message_from_bytes(raw, policy=email.policy.default)
    except Exception:  # noqa: BLE001
        return None
    for i, part in enumerate(msg.walk()):
        if i != index or not _is_attachment(part):
            continue
        payload = part.get_payload(decode=True) or b""
        return (
            part.get_filename() or f"attachment-{index}",
            part.get_content_type() or "application/octet-stream",
            payload,
        )
    return None


def extract_part(raw: bytes, index: int) -> tuple[str, bytes] | None:
    """Return (content_type, bytes) for any MIME part by walk index (MailHog compat)."""
    try:
        msg = email.message_from_bytes(raw, policy=email.policy.default)
    except Exception:  # noqa: BLE001
        return None
    for i, part in enumerate(msg.walk()):
        if i == index:
            return (
                part.get_content_type() or "application/octet-stream",
                part.get_payload(decode=True) or b"",
            )
    return None
