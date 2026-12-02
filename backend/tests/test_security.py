import uuid
import pytest
from fastapi.testclient import TestClient

from app.agent.tools import safe_eval_arithmetic
from app.core.config import get_settings
from app.main import app

client = TestClient(app)


def test_production_password_reset_hides_dev_token_and_prevents_enumeration(monkeypatch):
    email = f"sec_{uuid.uuid4().hex[:10]}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "Sec User", "password": "StrongPass123!"},
    )
    assert reg.status_code == 201

    settings = get_settings()
    monkeypatch.setattr(settings, "app_env", "production")

    r_exist = client.post("/api/v1/auth/forgot-password", json={"email": email})
    r_missing = client.post(
        "/api/v1/auth/forgot-password", json={"email": f"missing_{uuid.uuid4().hex[:8]}@example.com"}
    )
    assert r_exist.status_code == 200
    assert r_missing.status_code == 200
    assert "dev_reset_token" not in r_exist.json()
    assert "dev_reset_token" not in r_missing.json()
    assert r_exist.json()["message"] == r_missing.json()["message"]


def test_safe_arithmetic_blocks_code_execution_and_dos():
    for bad in [
        "__import__('os').system('whoami')",
        "open('/etc/passwd').read()",
        "2 ** 10000",
        "(1).__class__.__mro__",
        "1 / 0",
    ]:
        with pytest.raises(ValueError):
            safe_eval_arithmetic(bad)


def test_cross_user_isolation_across_all_resources():
    e1 = f"iso1_{uuid.uuid4().hex[:8]}@example.com"
    e2 = f"iso2_{uuid.uuid4().hex[:8]}@example.com"
    u1 = client.post("/api/v1/auth/register", json={"email": e1, "full_name": "U1", "password": "Password123!"}).json()
    u2 = client.post("/api/v1/auth/register", json={"email": e2, "full_name": "U2", "password": "Password123!"}).json()
    h1 = {"Authorization": f"Bearer {u1['access_token']}"}
    h2 = {"Authorization": f"Bearer {u2['access_token']}"}

    ws1 = client.get("/api/v1/workspaces", headers=h1).json()[0]["id"]
    doc1 = client.post(
        "/api/v1/documents/text",
        headers=h1,
        json={"workspace_id": ws1, "title": "Private Doc", "content": "Confidential salary is 99999."},
    ).json()["id"]

    # User 2 cannot read, preview, update, or delete User 1's workspace or document
    assert client.get(f"/api/v1/workspaces/{ws1}", headers=h2).status_code == 403
    assert client.get(f"/api/v1/documents/{doc1}", headers=h2).status_code == 403
    assert client.get(f"/api/v1/documents/{doc1}/preview", headers=h2).status_code == 403
    assert client.patch(f"/api/v1/documents/{doc1}", headers=h2, json={"title": "Hacked"}).status_code == 403
    assert client.delete(f"/api/v1/documents/{doc1}", headers=h2).status_code == 403
    assert client.post(
        "/api/v1/ai/ask",
        headers=h2,
        json={"workspace_id": ws1, "question": "What is the salary?"},
    ).status_code == 403
