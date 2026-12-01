import uuid
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_register_login_refresh_replay_and_reset():
    email = f"test_{uuid.uuid4().hex[:10]}@example.com"
    password = "StrongPass123!"

    # Register
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "Test User", "password": password},
    )
    assert reg.status_code == 201, reg.text
    data = reg.json()
    assert data["user"]["email"] == email
    access1 = data["access_token"]
    refresh1 = data["refresh_token"]

    # Duplicate email rejected
    dup = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "Dup", "password": password},
    )
    assert dup.status_code == 409

    # Get /me & update theme
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access1}"})
    assert me.status_code == 200
    assert me.json()["email"] == email

    upd = client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {access1}"},
        json={"preferred_theme": "light"},
    )
    assert upd.status_code == 200
    assert upd.json()["preferred_theme"] == "light"

    # Refresh token rotation
    ref = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh1})
    assert ref.status_code == 200
    refresh2 = ref.json()["refresh_token"]
    assert refresh2 != refresh1

    # Replay detection on refresh1 -> revokes family
    replay = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh1})
    assert replay.status_code == 401

    # refresh2 should also be revoked now because the family was compromised
    after_replay = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh2})
    assert after_replay.status_code == 401

    # Login again
    login = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200
    refresh3 = login.json()["refresh_token"]

    # Forgot & reset password
    forgot = client.post("/api/v1/auth/forgot-password", json={"email": email})
    assert forgot.status_code == 200
    dev_token = forgot.json().get("dev_reset_token")
    assert dev_token

    new_password = "NewStrongPass456!"
    reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": dev_token, "new_password": new_password},
    )
    assert reset.status_code == 200

    # Old refresh3 revoked after password reset
    post_reset_ref = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh3})
    assert post_reset_ref.status_code == 401

    # Login with new password succeeds
    login2 = client.post("/api/v1/auth/login", json={"email": email, "password": new_password})
    assert login2.status_code == 200


def test_guest_session_lifecycle():
    create = client.post("/api/v1/guest/sessions")
    assert create.status_code == 201, create.text
    g = create.json()
    token = g["guest_token"]
    assert token
    assert g["workspace_id"]

    current = client.get("/api/v1/guest/sessions/current", headers={"X-Guest-Token": token})
    assert current.status_code == 200
    assert current.json()["session_id"] == g["session_id"]

    deleted = client.delete("/api/v1/guest/sessions/current", headers={"X-Guest-Token": token})
    assert deleted.status_code == 200

    after = client.get("/api/v1/guest/sessions/current", headers={"X-Guest-Token": token})
    assert after.status_code == 401
