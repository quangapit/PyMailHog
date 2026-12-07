from __future__ import annotations

import os

from app.services.message_service import store_incoming
from app.storage import get_storage

ADMIN_EMAIL = os.environ["ADMIN_EMAIL"]
ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]
VIEWER_EMAIL = "viewer@pymailhog.dev"
VIEWER_PASSWORD = "viewer-password-123"


async def _login(client, email: str, password: str) -> dict:
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()


async def _seed() -> None:
    await store_incoming(
        b"Subject: rbac\r\n\r\nbody",
        envelope_from="a@example.com",
        envelope_to=["b@example.com"],
        storage=get_storage(),
    )


async def test_refresh_token_rotation(client) -> None:
    tokens = await _login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    resp = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert resp.status_code == 200
    refreshed = resp.json()
    assert refreshed["access_token"]

    # The old refresh token must no longer be usable (rotated).
    reuse = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert reuse.status_code == 401


async def test_logout_revokes_refresh(client) -> None:
    tokens = await _login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    await client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]})
    resp = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert resp.status_code == 401


async def test_viewer_read_allowed_delete_forbidden(client, auth_headers) -> None:
    created = await client.post(
        "/api/v1/users",
        headers=auth_headers,
        json={
            "email": VIEWER_EMAIL,
            "password": VIEWER_PASSWORD,
            "full_name": "Viewer",
            "role": "viewer",
        },
    )
    assert created.status_code == 201, created.text

    tokens = await _login(client, VIEWER_EMAIL, VIEWER_PASSWORD)
    viewer_headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    await _seed()
    listing = await client.get("/api/v1/messages", headers=viewer_headers)
    assert listing.status_code == 200
    assert listing.json()["total"] == 1

    forbidden = await client.delete("/api/v1/messages", headers=viewer_headers)
    assert forbidden.status_code == 403


async def test_superadmin_can_create_and_disable_user(client, auth_headers) -> None:
    created = await client.post(
        "/api/v1/users",
        headers=auth_headers,
        json={"email": "temp@pymailhog.dev", "password": "temp-password-123", "role": "admin"},
    )
    assert created.status_code == 201
    user_id = created.json()["id"]

    updated = await client.patch(
        f"/api/v1/users/{user_id}", headers=auth_headers, json={"is_active": False}
    )
    assert updated.status_code == 200
    assert updated.json()["is_active"] is False

    login = await client.post(
        "/api/v1/auth/login", json={"email": "temp@pymailhog.dev", "password": "temp-password-123"}
    )
    assert login.status_code == 401


async def test_change_password_persists(client, auth_headers) -> None:
    await client.post(
        "/api/v1/users",
        headers=auth_headers,
        json={
            "email": "pwchange@pymailhog.dev",
            "password": "old-password-123",
            "role": "viewer",
        },
    )
    tokens = await _login(client, "pwchange@pymailhog.dev", "old-password-123")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    resp = await client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": "old-password-123", "new_password": "new-password-456"},
    )
    assert resp.status_code == 200, resp.text

    old = await client.post(
        "/api/v1/auth/login",
        json={"email": "pwchange@pymailhog.dev", "password": "old-password-123"},
    )
    assert old.status_code == 401

    new = await client.post(
        "/api/v1/auth/login",
        json={"email": "pwchange@pymailhog.dev", "password": "new-password-456"},
    )
    assert new.status_code == 200

