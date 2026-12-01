from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_root():
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["app"] == "ContextAI"
    assert "X-Request-ID" in resp.headers


def test_health_db_real_neon():
    resp = client.get("/api/v1/health/db")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert "PostgreSQL 18" in (data["postgres_version"] or "")
    assert data["pgvector_version"] == "0.8.7"
    assert data["sslmode"] == "verify-full"


def test_health_ai_real_ollama():
    resp = client.get("/api/v1/health/ai")
    assert resp.status_code == 200
    data = resp.json()
    assert data["provider"] == "ollama"
    assert data["status"] == "ok"
    assert data["model_available"] is True
