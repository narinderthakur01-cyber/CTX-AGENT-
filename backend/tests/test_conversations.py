import uuid
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_guest_end_to_end_and_isolation():
    g = client.post("/api/v1/guest/sessions").json()
    g_headers = {"X-Guest-Token": g["guest_token"]}
    ws_id = g["workspace_id"]

    # Guest pastes a single sentence
    doc = client.post(
        "/api/v1/documents/text",
        headers=g_headers,
        json={
            "workspace_id": ws_id,
            "title": "Guest Fact",
            "content": "ContextAI runs locally with Ollama and Neon PostgreSQL.",
        },
    )
    assert doc.status_code == 201

    # Guest asks a question
    ask = client.post(
        "/api/v1/ai/ask",
        headers=g_headers,
        json={"workspace_id": ws_id, "question": "What database does ContextAI use?"},
    )
    assert ask.status_code == 200, ask.text
    ans = ask.json()
    conv_id = ans["conversation_id"]
    assert "Neon" in ans["assistant_message"]["content"] or "PostgreSQL" in ans["assistant_message"]["content"]
    assert len(ans["assistant_message"]["citations"]) >= 1

    # Registered user cannot access guest conversation
    email = f"iso_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "Other User", "password": "Password123!"},
    ).json()
    u_headers = {"Authorization": f"Bearer {reg['access_token']}"}
    assert client.get(f"/api/v1/conversations/{conv_id}", headers=u_headers).status_code == 403


def test_authenticated_conversations_smart_actions_dynamic_sources_and_export():
    email = f"conv_{uuid.uuid4().hex[:10]}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "Conv Tester", "password": "Password123!"},
    ).json()
    headers = {"Authorization": f"Bearer {reg['access_token']}"}
    ws_id = client.get("/api/v1/workspaces", headers=headers).json()[0]["id"]

    # Add Doc 1
    d1 = client.post(
        "/api/v1/documents/text",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "title": "Alpha Clinic",
            "content": "Alpha Clinic opened in 2019 in Chandigarh with 15 doctors.",
        },
    ).json()
    d1_id = d1["id"]

    # Ask first question (auto-creates conversation)
    ask1 = client.post(
        "/api/v1/ai/ask",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "document_ids": [d1_id],
            "scope_mode": "single",
            "question": "When did Alpha Clinic open?",
        },
    )
    assert ask1.status_code == 200, ask1.text
    conv_id = ask1.json()["conversation_id"]
    msg1_id = ask1.json()["assistant_message"]["id"]
    assert "2019" in ask1.json()["assistant_message"]["content"]

    # Follow-up question
    ask2 = client.post(
        "/api/v1/ai/ask",
        headers=headers,
        json={"conversation_id": conv_id, "question": "Where is it located?"},
    )
    assert ask2.status_code == 200
    assert "Chandigarh" in ask2.json()["assistant_message"]["content"]

    # Add Doc 2 mid-conversation and switch scope to selected [d1, d2]
    d2 = client.post(
        "/api/v1/documents/text",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "title": "Beta Clinic",
            "content": "Beta Clinic opened in 2022 in Mohali with 30 doctors.",
        },
    ).json()
    d2_id = d2["id"]

    src_upd = client.put(
        f"/api/v1/conversations/{conv_id}/sources",
        headers=headers,
        json={"scope_mode": "selected", "document_ids": [d1_id, d2_id]},
    )
    assert src_upd.status_code == 200
    assert len(src_upd.json()["selected_document_ids"]) == 2

    # Smart actions: compare & summarize & extract
    cmp_resp = client.post(
        "/api/v1/ai/smart-action",
        headers=headers,
        json={"conversation_id": conv_id, "action": "compare"},
    )
    assert cmp_resp.status_code == 200
    assert "Alpha" in cmp_resp.json()["assistant_message"]["content"] or "Beta" in cmp_resp.json()["assistant_message"]["content"]

    ext_resp = client.post(
        "/api/v1/ai/smart-action",
        headers=headers,
        json={"conversation_id": conv_id, "action": "extract"},
    )
    assert ext_resp.status_code == 200

    # Feedback & regenerate
    fb = client.post(
        "/api/v1/feedback",
        headers=headers,
        json={"message_id": msg1_id, "rating": "positive", "comment": "Accurate"},
    )
    assert fb.status_code == 200
    assert fb.json()["rating"] == "positive"

    regen = client.post(f"/api/v1/ai/messages/{msg1_id}/regenerate", headers=headers)
    assert regen.status_code == 200

    # Delete Doc 1 -> verify historical citation marks source_deleted=True
    assert client.delete(f"/api/v1/documents/{d1_id}", headers=headers).status_code == 200
    cites = client.get(f"/api/v1/ai/messages/{msg1_id}/citations", headers=headers)
    assert cites.status_code == 200
    assert any(c["source_deleted"] is True for c in cites.json())

    # Rename & export conversation
    ren = client.patch(
        f"/api/v1/conversations/{conv_id}",
        headers=headers,
        json={"title": "Clinic Comparison"},
    )
    assert ren.status_code == 200
    assert ren.json()["title"] == "Clinic Comparison"

    exp_md = client.get(f"/api/v1/conversations/{conv_id}/export?format=markdown", headers=headers)
    assert exp_md.status_code == 200
    assert "# Clinic Comparison" in exp_md.text
    assert "source deleted" in exp_md.text

    exp_json = client.get(f"/api/v1/conversations/{conv_id}/export?format=json", headers=headers)
    assert exp_json.status_code == 200
    assert len(exp_json.json()["messages"]) >= 4

    # Delete conversation
    assert client.delete(f"/api/v1/conversations/{conv_id}", headers=headers).status_code == 200
