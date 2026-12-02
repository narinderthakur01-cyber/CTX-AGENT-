import uuid
import pytest
from fastapi.testclient import TestClient

from app.agent.graph import run_context_agent
from app.api.deps import Actor
from app.db.models import User
from app.db.session import SessionLocal
from app.main import app

client = TestClient(app)

CRICKET_SOURCE = (
    "Cricket is a globally popular bat-and-ball sport played between two teams of 11 players each "
    "on a large oval field with a central rectangular pitch. The game's objective is to score more "
    "runs than the opposing team; the batting team uses a bat to hit a ball bowled by the fielding "
    "team, while fielders attempt to dismiss batsmen and restrict scoring."
)


@pytest.mark.asyncio
async def test_observed_cricket_hallucination_regression():
    email = f"cricket_{uuid.uuid4().hex[:10]}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "Cricket Regression", "password": "Password123!"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    user_id = uuid.UUID(reg.json()["user"]["id"])
    ws_id = uuid.UUID(client.get("/api/v1/workspaces", headers=headers).json()[0]["id"])

    doc = client.post(
        "/api/v1/documents/text",
        headers=headers,
        json={"workspace_id": str(ws_id), "title": "cricekt", "content": CRICKET_SOURCE},
    )
    assert doc.status_code == 201
    doc_id = uuid.UUID(doc.json()["id"])

    with SessionLocal() as db:
        actor = Actor(user=db.get(User, user_id))

        # 0. Empty knowledge scope -> immediate deterministic message without calling Ollama
        r_empty = await run_context_agent(
            db, actor, "Tell me about cricket.", ws_id, []
        )
        assert r_empty["status"] == "INSUFFICIENT_EVIDENCE"
        assert r_empty["answer"] == "Please upload a document or paste relevant information to get started."
        assert r_empty["cited_labels"] == []

        # 1. Observed hallucination: What are the different types of cricket matches?
        r_types = await run_context_agent(
            db, actor, "What are the different types of cricket matches?", ws_id, [doc_id]
        )
        print(f"\n[CRICKET_TYPES] status={r_types['status']}, cites={r_types['cited_labels']}, answer={r_types['answer']}")
        assert r_types["status"] == "INSUFFICIENT_EVIDENCE"
        assert r_types["cited_labels"] == []
        for forbidden in ("Test Match", "ODI", "One Day", "Twenty20", "T20"):
            assert forbidden.lower() not in r_types["answer"].lower()

        # 2. Supported factual: How many players are in each team?
        r_players = await run_context_agent(
            db, actor, "How many players are in each team?", ws_id, [doc_id]
        )
        print(f"[CRICKET_PLAYERS] status={r_players['status']}, answer={r_players['answer']}")
        assert r_players["status"] == "ANSWERED"
        assert "11" in r_players["answer"]
        assert "S1" in r_players["cited_labels"]

        # 3. Unrelated: Who developed Java?
        r_java = await run_context_agent(db, actor, "Who developed Java?", ws_id, [doc_id])
        print(f"[CRICKET_JAVA] status={r_java['status']}, answer={r_java['answer']}")
        assert r_java["status"] == "OUT_OF_CONTEXT"
        assert r_java["cited_labels"] == []

        # 4. Calculation: How many players are there across both teams?
        r_calc = await run_context_agent(
            db, actor, "How many players are there across both teams?", ws_id, [doc_id]
        )
        print(f"[CRICKET_CALC] status={r_calc['status']}, calcs={r_calc['calculations']}, answer={r_calc['answer']}")
        assert r_calc["status"] in ("ANSWERED", "PARTIALLY_ANSWERED")
        assert "22" in r_calc["answer"] or any(c.get("result") == 22.0 for c in r_calc.get("calculations", []))

        # 5. False premise: Is cricket played between teams of 15 players?
        r_fp = await run_context_agent(
            db, actor, "Is cricket played between teams of 15 players?", ws_id, [doc_id]
        )
        print(f"[CRICKET_FALSE_PREMISE] status={r_fp['status']}, answer={r_fp['answer']}")
        assert "11" in r_fp["answer"]
