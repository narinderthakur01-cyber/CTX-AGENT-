# AGENTS.md — ContextAI Engineering Rules

## Execution Strategy
- Work phase-by-phase on the `develop` branch only. Never modify, rename, or merge into `main`.
- Commit and push each verified phase separately to `origin/develop`.
- Maintain `PROJECT_STATUS.md` and `HANDOVER.md` at the end of each phase.

## Environment & Constraints
- **Python venv**: `contenv` (Python 3.13.3). Always use `.\contenv\Scripts\python.exe`.
- **Database**: Neon PostgreSQL 18 + `pgvector` 0.8.7 via `backend/app/db/connectivity.py` (`sslmode=verify-full` + Google DoH `hostaddr` fallback when system DNS refuses). Never hardcode DB IPs or disable TLS verification.
- **LLM**: Local Ollama at `http://localhost:11434` using `qwen3:1.7b` with `think=False` and `max_concurrency=1` (CPU-only, ~16 GB RAM).
- **Single-Agent Rule**: Use a single LangGraph agent with restricted deterministic tools. No multi-agent teams.
- **Security**: Never commit `.env`, `contenv/`, credentials, or user documents. Enforce ownership at DB query level.
