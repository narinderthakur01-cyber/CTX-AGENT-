import io
import uuid
import fitz
from docx import Document as DocxDocument
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _register_user():
    email = f"know_{uuid.uuid4().hex[:10]}@example.com"
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "Knowledge Tester", "password": "Password123!"},
    )
    assert resp.status_code == 201
    token = resp.json()["access_token"]
    ws_resp = client.get("/api/v1/workspaces", headers={"Authorization": f"Bearer {token}"})
    assert ws_resp.status_code == 200
    ws_id = ws_resp.json()[0]["id"]
    return {"Authorization": f"Bearer {token}"}, ws_id


def _make_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


def _make_docx_bytes(text: str) -> bytes:
    doc = DocxDocument()
    doc.add_heading("Sample Heading", level=1)
    doc.add_paragraph(text)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_workspace_document_crud_and_isolation():
    headers_a, ws_a = _register_user()
    headers_b, _ = _register_user()

    # Create second workspace for A
    ws2 = client.post(
        "/api/v1/workspaces",
        headers=headers_a,
        json={"name": "Research Lab", "description": "Papers"},
    )
    assert ws2.status_code == 201
    ws2_id = ws2.json()["id"]

    # Paste single sentence (no minimum length restriction)
    paste = client.post(
        "/api/v1/documents/text",
        headers=headers_a,
        json={
            "workspace_id": ws_a,
            "title": "ABC Pharmacy",
            "content": "ABC Pharmacy was established in 2015 in Mohali and employs 25 people.",
        },
    )
    assert paste.status_code == 201, paste.text
    doc_id = paste.json()["id"]
    assert paste.json()["chunk_count"] >= 1
    assert paste.json()["status"] == "completed"

    # Duplicate content rejected
    dup = client.post(
        "/api/v1/documents/text",
        headers=headers_a,
        json={
            "workspace_id": ws_a,
            "title": "ABC Duplicate",
            "content": "ABC Pharmacy was established in 2015 in Mohali and employs 25 people.",
        },
    )
    assert dup.status_code == 409

    # Cross-user isolation: User B cannot view User A's workspace or document
    assert client.get(f"/api/v1/workspaces/{ws_a}", headers=headers_b).status_code == 403
    assert client.get(f"/api/v1/documents/{doc_id}", headers=headers_b).status_code == 403
    assert client.delete(f"/api/v1/documents/{doc_id}", headers=headers_b).status_code == 403

    # Upload TXT, PDF, DOCX
    pdf_bytes = _make_pdf_bytes("ContextAI PDF verification content for page 1.")
    docx_bytes = _make_docx_bytes("ContextAI DOCX verification content in paragraph.")
    txt_bytes = b"ContextAI TXT verification content."

    upload = client.post(
        "/api/v1/documents/upload",
        headers=headers_a,
        data={"workspace_id": ws2_id},
        files=[
            ("files", ("notes.txt", txt_bytes, "text/plain")),
            ("files", ("paper.pdf", pdf_bytes, "application/pdf")),
            (
                "files",
                (
                    "report.docx",
                    docx_bytes,
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                ),
            ),
        ],
    )
    assert upload.status_code == 201, upload.text
    assert len(upload.json()) == 3

    # Scanned/blank PDF rejected cleanly
    blank_pdf = _make_pdf_bytes("")
    scanned = client.post(
        "/api/v1/documents/upload",
        headers=headers_a,
        data={"workspace_id": ws2_id},
        files=[("files", ("scanned.pdf", blank_pdf, "application/pdf"))],
    )
    assert scanned.status_code == 422

    # Append & preview
    upd = client.patch(
        f"/api/v1/documents/{doc_id}",
        headers=headers_a,
        json={"append_content": "It operates 24/7."},
    )
    assert upd.status_code == 200
    prev = client.get(f"/api/v1/documents/{doc_id}/preview", headers=headers_a)
    assert prev.status_code == 200
    assert "24/7" in prev.json()["extracted_text"]

    # Delete document & workspace
    assert client.delete(f"/api/v1/documents/{doc_id}", headers=headers_a).status_code == 200
    assert client.delete(f"/api/v1/workspaces/{ws2_id}", headers=headers_a).status_code == 200


def test_url_ssrf_protection():
    headers, ws_id = _register_user()
    for bad_url in [
        "http://localhost:8000/api/v1/health",
        "http://127.0.0.1:11434/api/tags",
        "http://169.254.169.254/latest/meta-data/",
        "file:///etc/passwd",
    ]:
        resp = client.post(
            "/api/v1/documents/url",
            headers=headers,
            json={"workspace_id": ws_id, "url": bad_url},
        )
        assert resp.status_code == 422, f"Expected 422 for {bad_url}, got {resp.status_code}"
