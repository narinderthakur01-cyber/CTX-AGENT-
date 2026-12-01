# HANDOVER.md — ContextAI Interruption Recovery

## Current State (End of Phase 4)
- **Backend**: FastAPI app with `/api/v1/health/*`, `/api/v1/auth/*`, `/api/v1/guest/*`, `/api/v1/workspaces/*`, and `/api/v1/documents/*`.
- **Database**: Alembic migrations `54d57b6f1ea2` and `a945b939e1db` applied on Neon PostgreSQL 18 (`documents.embedding_model`, `document_chunks.embedding` `Vector(384)` HNSW cosine index, `document_chunks.content_tsv` GIN `'simple'` index).
- **Embeddings**: `backend/app/providers/embeddings.py` uses `intfloat/multilingual-e5-small` (384 dims, CPU-only, `query:` / `passage:` prefixes, L2-normalized) with `torch-2.15.0+cpu` and `sentence-transformers-6.3.0`.
- **Hybrid Retrieval & Adaptive Context**: `backend/app/services/retrieval.py` (pgvector cosine + PostgreSQL `'simple'` FTS + RRF + neighbor expansion + ownership scoping) and `backend/app/services/context_builder.py` (direct context vs retrieval routing by token budget).

## Next Immediate Action (Phase 5)
1. Implement restricted deterministic agent tools in `backend/app/agent/tools.py` (math calculator, date calculator, unit converter, comparison, info extraction, context retrieval, evidence validation).
2. Implement single LangGraph workflow in `backend/app/agent/graph.py` & `state.py` (intent detection, direct/retrieval routing, tool execution, strict grounding, partial answers, conflict detection, citation validation).
3. Add Phase 5 tests with real Ollama `qwen3:1.7b` + Neon retrieval, commit, and push to `develop`.
