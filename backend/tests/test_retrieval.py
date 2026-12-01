import os
import time
import uuid
import psutil
import pytest
from fastapi.testclient import TestClient

from app.api.deps import Actor
from app.core.exceptions import ServiceUnavailableError
from app.db.models import Document, User, Workspace
from app.db.session import SessionLocal
from app.main import app
from app.providers.embeddings import get_embedding_provider
from app.services.context_builder import prepare_context
from app.services.retrieval import hybrid_retrieve

client = TestClient(app)


def _register_and_ws():
    email = f"rag_{uuid.uuid4().hex[:10]}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "RAG Tester", "password": "Password123!"},
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    user_id = uuid.UUID(reg.json()["user"]["id"])
    headers = {"Authorization": f"Bearer {token}"}
    ws_id = uuid.UUID(client.get("/api/v1/workspaces", headers=headers).json()[0]["id"])
    return headers, user_id, ws_id


def test_embedding_model_and_multilingual_hybrid_rag():
    provider = get_embedding_provider()
    vecs, embed_ms = provider.embed_passages(["ContextAI test passage"])
    assert len(vecs) == 1
    assert len(vecs[0]) == 384
    print(f"\n[PERF] Single passage embed: {embed_ms} ms, dim={len(vecs[0])}")

    headers_a, user_a_id, ws_a = _register_and_ws()
    headers_b, user_b_id, ws_b = _register_and_ws()

    # Document 1: English + company facts
    d1 = client.post(
        "/api/v1/documents/text",
        headers=headers_a,
        json={
            "workspace_id": str(ws_a),
            "title": "ABC Pharmacy Profile",
            "content": (
                "ABC Pharmacy was established in 2015 in Mohali, Punjab. "
                "It employs 25 pharmacists and support staff. "
                "Internal reference code: RX-MOHALI-9942."
            ),
        },
    )
    assert d1.status_code == 201, d1.text
    d1_id = uuid.UUID(d1.json()["id"])
    assert d1.json()["embedding_model"] == "intfloat/multilingual-e5-small"

    # Document 2: Hindi + Punjabi facts
    d2 = client.post(
        "/api/v1/documents/text",
        headers=headers_a,
        json={
            "workspace_id": str(ws_a),
            "title": "Multilingual Health Guide",
            "content": (
                "नियमित व्यायाम और संतुलित आहार हृदय स्वास्थ्य को बेहतर बनाते हैं।\n\n"
                "ਸਵੇਰੇ ਸੈਰ ਕਰਨਾ ਅਤੇ ਸਾਫ਼ ਪਾਣੀ ਪੀਣਾ ਸਿਹਤ ਲਈ ਬਹੁਤ ਲਾਭਦਾਇਕ ਹੈ।"
            ),
        },
    )
    assert d2.status_code == 201, d2.text
    d2_id = uuid.UUID(d2.json()["id"])

    # Document 3: Longer multi-chunk document (needle in middle)
    filler = " ".join(["General operational note about standard logistics."] * 80)
    long_content = f"{filler}\n\nThe annual solar energy output reached 480 megawatts in 2024.\n\n{filler}"
    d3 = client.post(
        "/api/v1/documents/text",
        headers=headers_a,
        json={"workspace_id": str(ws_a), "title": "Energy Report", "content": long_content},
    )
    assert d3.status_code == 201, d3.text
    d3_id = uuid.UUID(d3.json()["id"])
    assert d3.json()["chunk_count"] >= 2

    with SessionLocal() as db:
        user_a = db.get(User, user_a_id)
        user_b = db.get(User, user_b_id)
        actor_a = Actor(user=user_a)
        actor_b = Actor(user=user_b)

        # 1. English semantic retrieval (workspace scope)
        res_en, m_en = hybrid_retrieve(db, actor_a, "Where is ABC Pharmacy located?", ws_a, top_k=3)
        assert any(r.document_id == d1_id and "Mohali" in r.content for r in res_en)

        # 2. Exact keyword retrieval
        res_kw, _ = hybrid_retrieve(db, actor_a, "RX-MOHALI-9942", ws_a, top_k=3)
        assert res_kw and res_kw[0].document_id == d1_id

        # 3. Hinglish semantic retrieval
        res_hinglish, _ = hybrid_retrieve(db, actor_a, "ABC Pharmacy me kitne employees hai?", ws_a, top_k=3)
        assert any(r.document_id == d1_id for r in res_hinglish)

        # 4. Hindi semantic retrieval
        res_hi, _ = hybrid_retrieve(db, actor_a, "हृदय स्वास्थ्य के लिए क्या अच्छा है?", ws_a, top_k=3)
        assert any(r.document_id == d2_id for r in res_hi)

        # 5. Punjabi semantic retrieval
        res_pa, _ = hybrid_retrieve(db, actor_a, "ਸਿਹਤ ਲਈ ਸਵੇਰੇ ਕੀ ਕਰਨਾ ਚਾਹੀਦਾ ਹੈ?", ws_a, top_k=3)
        assert any(r.document_id == d2_id for r in res_pa)

        # 6. Single-document scope & multi-document scope
        res_single, _ = hybrid_retrieve(
            db, actor_a, "solar energy output", ws_a, document_ids=[d3_id], top_k=3
        )
        assert res_single and all(r.document_id == d3_id for r in res_single)
        assert any("480 megawatts" in r.content for r in res_single)

        res_multi, _ = hybrid_retrieve(
            db, actor_a, "Mohali", ws_a, document_ids=[d1_id, d2_id], top_k=3
        )
        assert all(r.document_id in (d1_id, d2_id) for r in res_multi)

        # 7. Cross-user isolation
        res_b, _ = hybrid_retrieve(db, actor_b, "ABC Pharmacy Mohali", ws_a, top_k=5)
        assert res_b == []

        # 8. Adaptive context routing (direct vs retrieval)
        ctx_direct = prepare_context(db, actor_a, "When was ABC Pharmacy founded?", ws_a, [d1_id])
        assert ctx_direct.mode == "direct"
        assert "[S1]" in ctx_direct.context_text

        ctx_ret = prepare_context(
            db, actor_a, "solar energy", ws_a, [d3_id], reserved_tokens=3600
        )
        assert ctx_ret.mode == "retrieval"
        assert any(ev.document_id == d3_id for ev in ctx_ret.evidence)

    # 9. Modified-document reindexing
    upd = client.patch(
        f"/api/v1/documents/{d1_id}",
        headers=headers_a,
        json={"content": "ABC Pharmacy relocated to Chandigarh in 2025 with 40 staff."},
    )
    assert upd.status_code == 200

    with SessionLocal() as db:
        actor_a = Actor(user=db.get(User, user_a_id))
        res_upd, _ = hybrid_retrieve(db, actor_a, "Chandigarh", ws_a, document_ids=[d1_id], top_k=3)
        assert res_upd and "Chandigarh" in res_upd[0].content
        res_old, _ = hybrid_retrieve(db, actor_a, "RX-MOHALI-9942", ws_a, document_ids=[d1_id], top_k=3)
        assert not any("RX-MOHALI-9942" in r.content for r in res_old)

    # 10. Deleted-document exclusion
    assert client.delete(f"/api/v1/documents/{d1_id}", headers=headers_a).status_code == 200
    with SessionLocal() as db:
        actor_a = Actor(user=db.get(User, user_a_id))
        res_del, _ = hybrid_retrieve(db, actor_a, "Chandigarh", ws_a, top_k=5)
        assert not any(r.document_id == d1_id for r in res_del)

    rss_mb = psutil.Process(os.getpid()).memory_info().rss / (1024 * 1024)
    print(f"[PERF] Retrieval latency: {m_en['retrieval_ms']} ms, Process RSS: {rss_mb:.1f} MB")


def test_embedding_failure_recovery(monkeypatch):
    headers, _, ws_id = _register_and_ws()

    # Simulate embedding provider failure during ingestion
    from app.services import ingestion as ing_mod

    class BrokenProvider:
        model_name = "broken-model"

        def embed_passages(self, texts):
            raise ServiceUnavailableError("Simulated embedding outage")

    monkeypatch.setattr(ing_mod, "get_embedding_provider", lambda: BrokenProvider())
    fail_resp = client.post(
        "/api/v1/documents/text",
        headers=headers,
        json={
            "workspace_id": str(ws_id),
            "title": "Failure Recovery Doc",
            "content": "This document will fail embedding initially then recover.",
        },
    )
    assert fail_resp.status_code == 503

    # Verify document was marked failed (not completed)
    docs = client.get(f"/api/v1/documents?workspace_id={ws_id}", headers=headers).json()
    failed_doc = next(d for d in docs if d["title"] == "Failure Recovery Doc")
    assert failed_doc["status"] == "failed"

    # Restore real provider and reprocess
    monkeypatch.undo()
    reproc = client.post(f"/api/v1/documents/{failed_doc['id']}/reprocess", headers=headers)
    assert reproc.status_code == 200, reproc.text
    assert reproc.json()["status"] == "completed"
    assert reproc.json()["chunk_count"] >= 1
