import time
import uuid
from dataclasses import dataclass
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.deps import Actor
from app.db.models import Document, DocumentChunk
from app.providers.embeddings import get_embedding_provider


@dataclass
class RetrievedChunk:
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    document_title: str
    source_type: str
    source_url: str | None
    page_number: int | None
    section_title: str | None
    paragraph_index: int | None
    chunk_index: int
    content: str
    semantic_score: float = 0.0
    keyword_score: float = 0.0
    rrf_score: float = 0.0


def hybrid_retrieve(
    db: Session,
    actor: Actor,
    query: str,
    workspace_id: uuid.UUID,
    document_ids: list[uuid.UUID] | None = None,
    top_k: int = 6,
    expand_neighbors: bool = False,
) -> tuple[list[RetrievedChunk], dict[str, float]]:
    """
    Hybrid retrieval combining pgvector cosine similarity and PostgreSQL 'simple'
    full-text search with Reciprocal Rank Fusion (RRF), strictly scoped by ownership.
    """
    t0 = time.perf_counter()
    provider = get_embedding_provider()
    query_vec, embed_ms = provider.embed_query(query)

    candidate_limit = max(top_k * 3, 15)

    # Base ownership + completed document filter
    base_filters = [
        DocumentChunk.workspace_id == workspace_id,
        Document.status == "completed",
        DocumentChunk.embedding.isnot(None),
    ]
    if actor.user is not None:
        base_filters.append(DocumentChunk.user_id == actor.user.id)
    elif actor.guest_session is not None:
        base_filters.append(DocumentChunk.guest_session_id == actor.guest_session.id)

    if document_ids is not None:
        if len(document_ids) == 0:
            return [], {"embed_ms": embed_ms, "retrieval_ms": 0.0}
        base_filters.append(DocumentChunk.document_id.in_(document_ids))

    # 1. Semantic vector search
    dist_expr = DocumentChunk.embedding.cosine_distance(query_vec)
    sem_rows = (
        db.query(DocumentChunk, Document, (1.0 - dist_expr).label("sim"))
        .join(Document, Document.id == DocumentChunk.document_id)
        .filter(*base_filters)
        .order_by(dist_expr.asc())
        .limit(candidate_limit)
        .all()
    )

    # 2. PostgreSQL full-text search ('simple' config for multilingual safety) + exact phrase fallback
    ts_query = func.plainto_tsquery("simple", query)
    ts_rank = func.ts_rank_cd(DocumentChunk.content_tsv, ts_query)
    kw_rows = (
        db.query(DocumentChunk, Document, ts_rank.label("rank"))
        .join(Document, Document.id == DocumentChunk.document_id)
        .filter(
            *base_filters,
            or_(
                DocumentChunk.content_tsv.op("@@")(ts_query),
                DocumentChunk.content.ilike(f"%{query.strip()[:60]}%"),
            ),
        )
        .order_by(ts_rank.desc())
        .limit(candidate_limit)
        .all()
    )

    # 3. Reciprocal Rank Fusion (k = 60)
    k = 60.0
    merged: dict[uuid.UUID, RetrievedChunk] = {}

    for rank_idx, (chunk, doc, sim) in enumerate(sem_rows, start=1):
        item = merged.get(chunk.id)
        if item is None:
            item = RetrievedChunk(
                chunk_id=chunk.id,
                document_id=doc.id,
                document_title=doc.title,
                source_type=doc.source_type,
                source_url=doc.source_url,
                page_number=chunk.page_number,
                section_title=chunk.section_title,
                paragraph_index=chunk.paragraph_index,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
            )
            merged[chunk.id] = item
        item.semantic_score = float(sim or 0.0)
        item.rrf_score += 1.0 / (k + rank_idx)

    for rank_idx, (chunk, doc, kw_score) in enumerate(kw_rows, start=1):
        item = merged.get(chunk.id)
        if item is None:
            item = RetrievedChunk(
                chunk_id=chunk.id,
                document_id=doc.id,
                document_title=doc.title,
                source_type=doc.source_type,
                source_url=doc.source_url,
                page_number=chunk.page_number,
                section_title=chunk.section_title,
                paragraph_index=chunk.paragraph_index,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
            )
            merged[chunk.id] = item
        item.keyword_score = float(kw_score or 0.0)
        item.rrf_score += 1.0 / (k + rank_idx)

    ranked = sorted(merged.values(), key=lambda r: r.rrf_score, reverse=True)[:top_k]

    # 4. Optional surrounding context expansion (adjacent chunk from same doc)
    if expand_neighbors and ranked:
        seen_ids = {r.chunk_id for r in ranked}
        neighbor_pairs = [(r.document_id, r.chunk_index + 1) for r in ranked]
        for doc_id, next_idx in neighbor_pairs[:3]:
            neighbor = (
                db.query(DocumentChunk, Document)
                .join(Document, Document.id == DocumentChunk.document_id)
                .filter(
                    *base_filters,
                    DocumentChunk.document_id == doc_id,
                    DocumentChunk.chunk_index == next_idx,
                )
                .first()
            )
            if neighbor and neighbor[0].id not in seen_ids:
                c, d = neighbor
                seen_ids.add(c.id)
                ranked.append(
                    RetrievedChunk(
                        chunk_id=c.id,
                        document_id=d.id,
                        document_title=d.title,
                        source_type=d.source_type,
                        source_url=d.source_url,
                        page_number=c.page_number,
                        section_title=c.section_title,
                        paragraph_index=c.paragraph_index,
                        chunk_index=c.chunk_index,
                        content=c.content,
                        rrf_score=0.0,
                    )
                )

    total_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    return ranked, {"embed_ms": embed_ms, "retrieval_ms": total_ms}
