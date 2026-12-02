# HANDOVER.md — ContextAI Interruption Recovery

## Current State
- **VS Code Launchers**: `back.bat` (port `8000`, `contenv`) and `front.bat` (port `5173`) in repo root. Both ports `5173` and `8000` are released.
- **Database Resilience**: `backend/app/db/connectivity.py` probes IPv4 addresses via system DNS / Google DoH (`_pick_reachable_ipv4`) while preserving `sslmode=verify-full`; `backend/app/core/exceptions.py` returns structured `503 database_unavailable` JSON on `OperationalError`; `db_connect_timeout` raised to `20s`.
- **Fast-Path & Grounding**: `backend/app/agent/graph.py` handles greetings/pleasantries (`0` LLM calls) and empty-knowledge / missing-data / out-of-scope early returns.
- **Frontend**: URL input removed from `WorkspacePage.tsx`; live elapsed timer + animated `LivingOrb` in chat area; actionable guest error + retry on `LandingPage.tsx`. `vitest` (`3/3`) and `vite build` passed.

## External Network Blocker
- Outbound TCP port `5432` to Neon (`ep-tiny-rain-bd0wrxz2-pooler.c-8.us-east-2.aws.neon.tech`) is experiencing intermittent timeouts on this network (`3.14.138.241:5432` timed out; `77.112.129.102:5432` timed out during `psycopg` handshake).
