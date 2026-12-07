from __future__ import annotations

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


def _fernet() -> Fernet:
    """Build a Fernet from ENCRYPTION_KEY.

    If no key is configured we derive one from SECRET_KEY so dev works without
    extra setup; production validation requires a real ENCRYPTION_KEY.
    """
    key = settings.encryption_key
    if not key:
        digest = hashlib.sha256(settings.secret_key.encode("utf-8")).digest()
        key = base64.urlsafe_b64encode(digest).decode()
    return Fernet(key.encode() if isinstance(key, str) else key)


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    return _fernet().encrypt(plaintext.encode("utf-8")).decode()


def decrypt_secret(token: str) -> str:
    if not token:
        return ""
    try:
        return _fernet().decrypt(token.encode("utf-8")).decode()
    except InvalidToken:
        # Wrong or rotated ENCRYPTION_KEY: treat as "no password" rather than crash.
        return ""
