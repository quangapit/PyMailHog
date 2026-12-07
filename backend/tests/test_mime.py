from __future__ import annotations

from email.message import EmailMessage
from email.utils import formatdate

from app.services.mime import extract_attachment, extract_part, parse_email


def build_message() -> bytes:
    msg = EmailMessage()
    msg["From"] = "Alice Example <alice@example.com>"
    msg["To"] = "Bob <bob@example.com>"
    msg["Cc"] = "carol@example.com"
    msg["Reply-To"] = "reply@example.com"
    msg["Subject"] = "Test subject"
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = "<abc123@example.com>"
    msg.set_content("Hello plain body")
    msg.add_alternative("<p>Hello <b>html</b> body</p>", subtype="html")
    msg.add_attachment(
        b"\x00\x01binarydata", maintype="application", subtype="octet-stream", filename="data.bin"
    )
    return msg.as_bytes()


def test_parse_multipart_email() -> None:
    raw = build_message()
    parsed = parse_email(raw, envelope_from="alice@example.com", envelope_to=["bob@example.com"])

    assert parsed.from_addr == "alice@example.com"
    assert parsed.from_name == "Alice Example"
    assert parsed.subject == "Test subject"
    assert parsed.to_addrs == ["bob@example.com"]
    assert parsed.cc == ["carol@example.com"]
    assert parsed.reply_to == "reply@example.com"
    assert parsed.message_id == "<abc123@example.com>"
    assert parsed.text is not None and "Hello plain body" in parsed.text
    assert parsed.html is not None and "<b>html</b>" in parsed.html
    assert parsed.has_attachments
    assert parsed.parse_error is False


def test_attachment_extraction_roundtrip() -> None:
    raw = build_message()
    parsed = parse_email(raw)
    assert len(parsed.attachments) == 1
    meta = parsed.attachments[0]
    assert meta.filename == "data.bin"
    assert meta.content_type == "application/octet-stream"
    assert meta.size == len(b"\x00\x01binarydata")

    found = extract_attachment(raw, meta.index)
    assert found is not None
    filename, content_type, data = found
    assert filename == "data.bin"
    assert content_type == "application/octet-stream"
    assert data == b"\x00\x01binarydata"


def test_extract_part_by_index() -> None:
    raw = build_message()
    found = extract_part(raw, 0)
    assert found is not None
    assert found[0].startswith("multipart/")


def test_envelope_fallback_for_missing_to() -> None:
    raw = b"Subject: no recipient header\r\n\r\nbody"
    parsed = parse_email(raw, envelope_from="sender@x.com", envelope_to=["rcpt@x.com"])
    assert parsed.to_addrs == ["rcpt@x.com"]
    assert parsed.from_addr == "sender@x.com"
    assert parsed.subject == "no recipient header"


def test_malformed_input_does_not_raise() -> None:
    parsed = parse_email(b"\xff\xfe not really an email", envelope_from="a@b.c")
    assert parsed.size > 0
