# ContextAI — Final Pre-Deployment Audit Report

**Date**: 2026-12-02  
**Branch**: `develop`  
**Base Commit Audited**: `9f7b121` (with final fixes committed on `develop`)  
**Overall Classification**: **NOT READY — CRITICAL BLOCKER** *(for cloud deployment as currently configured)*  
**Local VS Code Execution (`back.bat` + `front.bat`)**: **VERIFIED WORKING**

---

## 1. Overall Audit Result

The local application stack (FastAPI + Neon PostgreSQL 18.7 / `pgvector` 0.8.7 + local Ollama `qwen3:1.7b` + `intfloat/multilingual-e5-small` + React/Vite frontend) passed all regression, security, API, knowledge management, and browser smoke checks with **zero HTTP 500/503 errors**.

However, **cloud deployment is NOT READY** until two critical blockers are resolved:
1. **Inference Architecture**: Default `.env` / `Settings` uses `LLM_PROVIDER=local` (`OLLAMA_HOST=http://localhost:11434`). A cloud-hosted FastAPI backend cannot reach Ollama on a local laptop. Cloud deployment requires switching to `LLM_PROVIDER=hosted` (already implemented via `HostedOpenAICompatProvider`) with valid `HOSTED_LLM_BASE_URL`, `HOSTED_LLM_API_KEY`, and `HOSTED_LLM_MODEL`, or deploying a dedicated Ollama service. Similarly, `EMBEDDING_PROVIDER=local` (`sentence-transformers` + PyTorch) requires ~1–1.5 GB RAM and ~15–37s CPU cold-start; small cloud instances should use `EMBEDDING_PROVIDER=hosted` (with a 384-dim compatible model) or >= 2 GB RAM.
2. **Incomplete Python Dependency Manifest**: Root `requirements.txt` contains only 13 packages (missing `fastapi`, `uvicorn`, `sqlalchemy`, `psycopg`, `langgraph`, `sentence-transformers`, `pymupdf`, `python-docx`, `alembic`, etc.), and `backend/requirements.txt` does not exist. A complete backend `requirements.txt` must be generated before cloud build.

---

## 2. Root Fixes Included in This Audit

- **`backend/app/api/v1/ai.py`**: Restructured `_execute_and_persist` into short-lived DB phases (commit/close request session before `run_context_agent`, persist in fresh `SessionLocal()` afterward) so Neon pooled connections are never held idle-in-transaction across slow CPU-based Ollama inference.
- **`backend/app/agent/graph.py`**: Allowed `db: Session | None` in `run_context_agent`; `prepare_knowledge` opens and immediately closes a short-lived `SessionLocal()` when `db is None`.
- **`backend/app/core/config.py`**: Increased `db_connect_timeout` from `8` to `15` seconds to prevent `psycopg.errors.ConnectionTimeout` during Neon TLS handshakes and cold starts.
- **`backend/app/core/exceptions.py`, `backend/app/providers/llm.py`, `backend/app/providers/embeddings.py`**: Added structured 5xx error codes (`DATABASE_UNAVAILABLE`, `AI_SERVICE_TIMEOUT`, `AI_SERVICE_UNAVAILABLE`, `EMBEDDING_UNAVAILABLE`, `INTERNAL_SERVER_ERROR`) with `request_id` and stage logging.
- **`frontend/src/pages/WorkspacePage.tsx`**: Preserved unsent user question text in the composer when `api.ask()` fails.

---

## 3. Passed, Failed, and Unverified Checks

| Check | Result | Scope & Notes |
|---|---|---|
| Backend Regression & Security Suite (`pytest tests/ -q`) | **PASSED (`18/18`)** | `593.91s`; covers `test_agent`, `test_auth`, `test_conversations`, `test_cricket_regression`, `test_health`, `test_knowledge`, `test_retrieval`, `test_security` |
| Frontend Unit Suite (`npx vitest run`) | **PASSED (`3/3`)** | `App.test.tsx` (`12.23s`) |
| Frontend Production Build (`tsc -b && vite build`) | **PASSED** | Built cleanly in `12.94s` (`dist/` generated) |
| Database & Services Check | **PASSED** | Neon PostgreSQL `18.7`, `pgvector 0.8.7`, `sslmode=verify-full`, Alembic `a945b939e1db (head)`, Ollama `qwen3:1.7b` (`model_available: true`), cached embedding (`96.42ms`) |
| Auth & API Verification | **PASSED** | Guest create (`201`), restore (`200`), workspaces/docs (`200`), conv create/get (`201`/`200`), cross-guest isolation (`403`/`403`), register/login/me (`201`/`200`/`200`) |
| Knowledge Management Workflow | **PASSED** | Paste (`201`, `7.44s`), Upload `.txt` (`201`, `7.43s`), Preview (`200`), Edit & Reindex (`200`, `7.21s`), Scope `PUT /sources` (`200`), Delete (`200`), Post-delete preview (`404`) & chat (`200 INSUFFICIENT_EVIDENCE`) |
| Compact AI Evaluation (12 cases) | **10/12 Full Pass, 2/12 Conservative Fallback (0 Unsupported Claims)** | All 12 returned HTTP `200`; Cases 6 & 7 returned exact source figures via fail-closed fallback without derived arithmetic |
| Real Browser Smoke Test (`http://127.0.0.1:5173`) | **PASSED** | Landing, Guest entry, URL input absent, Paste/index, Loading orb & timer, Citation preview, Sidebar history, Light/dark theme, Mobile `390x844`, `/login`, 0 console/network errors |
| Full 60-Case Eval | **NOT RE-RUN (By Policy)** | Excluded per audit instructions; Phase 8B baseline was `50/60` (`ab9655a`) |

---

## 4. Database Connectivity & Performance Metrics

- **Initial SQLAlchemy `engine.connect()` (`SELECT 1` + `pgvector`)**: `8522.3 ms` (via Google DoH IPv4 fallback + `sslmode=verify-full`)
- **5x Repeated `SessionLocal()` `SELECT 1`**: `[1428.0, 1456.0, 1742.7, 1798.9, 1614.0] ms` (0 failures, clean pool reuse)
- **Alembic Migration**: `a945b939e1db (head)`
- **Health / Readiness**: `GET /api/v1/health` -> `200`, `GET /api/v1/health/ready` -> `200`
- **Embedding Model (`intfloat/multilingual-e5-small`, 384-dim)**: `37279.06 ms` cold load, `96.42 ms` cached query
- **Indexing Times**: Paste text `7436.1 ms`, File upload `7429.6 ms`, Edit & reindex `7214.2 ms`

---

## 5. Compact 12-Case AI Evaluation Results

Source: `"GreenLeaf Technologies was established in 2018 in Mohali by Rahul Sharma. The company has 120 employees, including 80 developers and 40 administrative staff. In 2024, it generated revenue of ₹50 lakh and recorded expenses of ₹35 lakh. Its flagship product, SolarFlow, costs ₹25,000 per unit."`

| # | Question | HTTP | Time | Status | Routing | Observed Output Summary | Result |
|---|---|---|---|---|---|---|---|
| 1 | `Hi` | 200 | 9.82s | `ANSWERED` | `none` | `"Hello! How can I help you explore your information?"` (0 LLM calls) | Pass |
| 2 | `How are you` | 200 | 10.71s | `ANSWERED` | `none` | `"I'm ready to help! Upload a document or paste some information to get started."` (0 LLM calls) | Pass |
| 3 | `What is Python?` (empty) | 200 | 12.04s | `INSUFFICIENT_EVIDENCE` | `empty` | `"Please upload a document or paste relevant information to get started."` (0 LLM calls) | Pass |
| 4 | `When was GreenLeaf established?` | 200 | 26.21s | `ANSWERED` | `direct` | `"GreenLeaf Technologies was established in 2018."` `[S1]` | Pass |
| 5 | `Who founded the company?` | 200 | 23.23s | `ANSWERED` | `direct` | `"Rahul Sharma"` `[S1]` | Pass |
| 6 | `What was the profit in 2024?` | 200 | 35.71s | `ANSWERED` | `direct` | Returned exact revenue (`₹50 lakh`) and expenses (`₹35 lakh`) `[S1]` via fail-closed fallback (did not compute `₹15 lakh`) | Conservative Fallback |
| 7 | `What percentage of employees are developers?` | 200 | 46.26s | `PARTIALLY_ANSWERED` | `direct` | Returned `120 employees, including 80 developers and 40 administrative staff` `[S1]` (did not compute `66.67%`) | Conservative Fallback |
| 8 | `Company kahan hai?` | 200 | 25.66s | `ANSWERED` | `direct` | `"GreenLeaf Technologies is located in Mohali."` `[S1]` | Pass |
| 9 | `Who is the current CEO?` | 200 | 16.34s | `INSUFFICIENT_EVIDENCE` | `direct` | `"The provided content doesn't contain enough information to answer this question. Please add relevant data."` | Pass |
| 10 | `Who founded the company and what is his salary?` | 200 | 28.44s | `PARTIALLY_ANSWERED` | `direct` | `"The company was founded by Rahul Sharma in 2018 in Mohali. The information about Rahul Sharma's salary is not provided in the given facts."` `[S1]` | Pass |
| 11 | `What is the capital of France?` | 200 | 15.55s | `OUT_OF_CONTEXT` | `direct` | `"This question is outside the scope of your provided content."` | Pass |
| 12 | `What are the types of cricket matches?` | 200 | 17.25s | `INSUFFICIENT_EVIDENCE` | `direct` | `"The provided content doesn't contain enough information to answer this question. Please add relevant data."` (0 hallucinated match types) | Pass |

**Observed Unsupported Claims**: `0` across all 12 cases.

---

## 6. Security & Deployment Readiness Audit

- **Security (`test_security.py` + API checks)**: Passed. Guest and registered-user ownership enforced at DB query level (`403` on cross-guest access); `.env` and `contenv/` are gitignored and not committed; `sslmode=verify-full` + `certifi` enforced for Neon PostgreSQL; `dev_reset_token` is suppressed when `APP_ENV=production`.
- **Email / Password Reset**: `POST /api/v1/auth/forgot-password` has no SMTP delivery configured (`email_delivery_configured: false`). Users cannot receive reset emails in production until SMTP/transactional email is integrated.
- **Required Production Environment Variables (no secret values)**:
  - Backend: `DATABASE_URL`, `APP_ENV=production`, `JWT_SECRET_KEY`, `CORS_ORIGINS`, `LLM_PROVIDER=hosted`, `HOSTED_LLM_BASE_URL`, `HOSTED_LLM_API_KEY`, `HOSTED_LLM_MODEL`, `EMBEDDING_PROVIDER=hosted` (recommended for low-RAM hosts; must match `EMBEDDING_DIMENSION=384`), `DB_CONNECT_TIMEOUT=15`
  - Frontend: `VITE_API_BASE_URL` (set to deployed backend origin, e.g. `https://api.example.com`)
- **Recommended Production Startup**:
  - Backend: `uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 2` (run `alembic upgrade head` prior to boot)
  - Frontend: Serve static `frontend/dist` built via `npm run build` with `VITE_API_BASE_URL` set.
