# ContextAI — Complete Project Audit & Repair Report

**Date**: 2026-12-02  
**Branch**: `develop`  
**Database**: Neon PostgreSQL 18.7 (`pgvector` 0.8.7, `sslmode=verify-full`)  
**LLM / Embeddings**: Ollama `qwen3:1.7b` (`think=False`, `keep_alive="15m"`) + `intfloat/multilingual-e5-small` (384 dims, CPU)

---

## 1. Confirmed Root Causes & Implemented Fixes

### A. Database Connectivity & HTTP 503 (`backend/app/db/connectivity.py`, `config.py`, `exceptions.py`)
- **Root Cause 1 (Forced IPv4 regression)**: A prior patch in `connectivity.py` forced `socket.AF_INET` (`_pick_reachable_ipv4`) even when system DNS succeeded. On this Wi-Fi network, IPv6 routes to Neon succeeded consistently (`~289–301ms`), whereas Neon IPv4 endpoints experienced intermittent timeouts.
- **Root Cause 2 (Long per-address timeout)**: `db_connect_timeout=20`–`30s` caused `psycopg` to stall up to 20–30s per unreachable DNS address before failing over.
- **Root Cause 3 (Silent `503` handler)**: `exceptions.py` returned `503 database_unavailable` without logging the underlying `OperationalError` traceback.
- **Fix**:
  - Restored natural system DNS first (allowing IPv6 & IPv4), falling back to Google DoH + `_pick_reachable_ipv4()` only when system DNS fails (`gaierror`), while preserving `sslmode=verify-full` and `certifi.where()`.
  - Set `db_connect_timeout=8` in `config.py` for fast failover across DNS entries.
  - Added sanitized `logger.error(..., exc_info=True)` in `db_operational_error_handler` (`exceptions.py`).

### B. Session Wipe & Stale `403` Workspace/Conversation IDs (`frontend/src/context/AppContext.tsx`, `WorkspacePage.tsx`)
- **Root Cause 1 (`AppContext.tsx`)**: `refreshIdentity()` caught *all* errors (including temporary `503` / network timeouts) and executed `tokenStore.clearAll()`, destroying valid user/guest sessions on transient DB hiccups.
- **Root Cause 2 (`WorkspacePage.tsx` & `AppContext.tsx`)**: `sessionStorage` keys `ctx_active_ws` and `ctx_active_conv` and React Query cache were not cleared when switching between guest and registered accounts, causing the new session to query the previous session's workspace/conversation IDs (`403 Forbidden`).
- **Fix**:
  - `refreshIdentity()` now clears `tokenStore` only on `401 Unauthorized`.
  - Added `clearWorkspaceSession()` (clearing `ctx_active_ws`, `ctx_active_conv`, and `qc.clear()`) on `signOut`, `startGuest`, and `setAuthenticatedUser`.
  - `WorkspacePage.tsx` auto-resets `activeConversationId = null` on `403`/`404` or workspace mismatch.

### C. Deterministic Fast-Path & Missing-Data Behavior (`backend/app/agent/graph.py`)
- Added `_match_conversational_reply()` for English/Hindi/Hinglish/Punjabi greetings and pleasantries (`0` Ollama calls, `0` embeddings, `0.02 ms` in-process).
- Enforced deterministic early returns without calling Ollama when no knowledge exists (`"Please upload a document or paste relevant information to get started."`), and concise responses for missing evidence and out-of-scope queries.

### D. Frontend UX & VS Code Scripts (`WorkspacePage.tsx`, `LandingPage.tsx`, `back.bat`, `front.bat`)
- Removed URL ingestion UI from `WorkspacePage.tsx` (retaining `Paste` and `Upload`).
- Added animated `<LivingOrb size="sm" state="processing" />` + `"Preparing your answer..."` + live elapsed-time counter (`0.0s`) in the chat area.
- Added actionable guest session error banner with **Retry** button on `LandingPage.tsx`.
- Enhanced `back.bat` startup banner and preserved `front.bat` for independent VS Code execution.

---

## 2. Database Connection Isolation Results (Verified `task-721`)
| Layer | Result | Measured Latency |
|---|---|---|
| A1. System DNS | 3 IPv6 + 3 IPv4 records resolved | — |
| A2. Google DoH (A) | 3 IPv4 records resolved | — |
| B. TCP Port 5432 | All 3 IPv6 + 3 IPv4 endpoints `OK` | `279–307 ms` |
| C. Direct `psycopg` (`SELECT 1`) | `(1,)` | `3.42 s` |
| E/F. App SQLAlchemy Engine (`SELECT 1`) | `1` | `4.86 s` |
| J.1–J.5. Pooled ORM Queries | `count=20` (5/5 passed) | `845–940 ms` |
| K. Post-`dispose()` Recovery (`SELECT 1`) | `1` | `3.02 s` |

---

## 3. Verification Results
- **Backend Regression Suite (`task-736`)**: **11/11 passed** (`4m 57s`):
  - `tests/test_health.py` (3/3): root, real Neon DB, real Ollama `qwen3:1.7b`.
  - `tests/test_auth.py` (2/2): register, login, refresh rotation, replay detection, password reset, guest lifecycle.
  - `tests/test_security.py` (3/3): production password-reset token hiding & enumeration protection, safe AST arithmetic, cross-user resource isolation.
  - `tests/test_knowledge.py` (2/2): workspace/document CRUD, TXT/PDF/DOCX ingestion, scanned PDF rejection, SSRF protection, isolation.
  - `tests/test_cricket_regression.py` (1/1): empty-knowledge early return + original cricket hallucination regression (`INSUFFICIENT_EVIDENCE` on match types, `ANSWERED` on 11 players, `OUT_OF_CONTEXT` on Java, `22` calculation, false-premise correction).
- **Frontend Tests & Production Build (`task-735`)**:
  - `vitest run`: **3/3 passed** (`14.22 s`).
  - `tsc -b && vite build`: **Succeeded** (`11.02 s`).
- **End-to-End API Smoke (`task-710`)**:
  - Guest session (`201`, `3.38 s`), `"Hi"` (`200`, `0` LLM calls, `5.36 s`), empty-knowledge question (`200`, `0` LLM calls, `5.61 s`), document ingestion (`201`, `20.47 s`), supported QA (`200`, `26.30 s`), missing-evidence QA (`200`, `8.02 s`).

---

## 4. Security & Deployment Readiness
- **Security**: Argon2 password hashing, JWT + refresh token rotation with family revocation on replay, production password-reset token suppression, AST-only arithmetic tool, SSRF validation, sanitized Markdown (`rehype-sanitize`), and DB-level ownership filtering all verified.
- **Remaining Deployment Blockers**:
  1. Hosted LLM/embedding provider credentials (production cannot reach `localhost:11434` Ollama).
  2. Production SMTP provider for password reset emails.
  3. Update `CORS_ORIGINS` and `JWT_SECRET_KEY` for production domains.
