# HANDOVER.md — ContextAI Interruption Recovery

## Current State
- **VS Code Launchers**: `back.bat` (port `8000`, `contenv`) and `front.bat` (port `5173`) in repo root. Both ports `5173` and `8000` are released for independent VS Code startup.
- **Database Connectivity Fix**: `backend/app/db/connectivity.py` tries natural system DNS first (supporting IPv6 & IPv4) and falls back to Google DoH + `_pick_reachable_ipv4()` only on `gaierror`, preserving `sslmode=verify-full`. `db_connect_timeout` is set to `8s` so `psycopg` fails fast past unreachable DNS entries instead of timing out for 20–30s per IP.
- **Verified End-to-End (`task-710`)**: `SELECT 1` (`6.04s`), `POST /api/v1/guest/sessions` (`201`, `3.38s`), `Hi` (`200`, `0` LLM calls), empty-knowledge question (`200`, `0` LLM calls), document ingestion (`201`, `20.47s`), supported cricket QA (`200`, `ANSWERED`), and missing-evidence cricket QA (`200`, `INSUFFICIENT_EVIDENCE`).
- **Frontend**: URL input removed; animated `LivingOrb` + live elapsed timer in chat; guest error retry; `vitest` (`3/3`) and `vite build` passed.
