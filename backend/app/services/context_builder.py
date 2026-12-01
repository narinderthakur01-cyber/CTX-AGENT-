import uuid
from dataclasses import dataclass
from sqlalchemy.orm import Session

from app.api.deps import Actor
from app.core.config import get_settings
from app.db.models import Document
from app.services.retrieval import RetrievedChunk, hybrid_retrieve


@dataclass
class EvidenceItem:
    label: str  # e.g. "S1", "S2"
    document_id: uuid.UUID
    chunk_id: uuid.UUID | None
    document_title: str
    source_type: str
    source_url: str | None
    page_number: int | None
    section_title: str | None
    paragraph_index: int | None
    content: str


@dataclass
class PreparedContext:
    mode: str  # "direct", "retrieval", "empty"
    context_text: str
    evidence: list[EvidenceItem]
    total_tokens_estimate: int
    metrics: dict[str, float]


def prepare_context(
    db: Session,
    actor: Actor,
    query: str,
    workspace_id: uuid.UUID,
    document_ids: list[uuid.UUID] | None = None,
    top_k: int = 6,
    reserved_tokens: int = 1600,
) -> PreparedContext:
    """
    Adaptive context routing:
    - Direct context mode when selected completed documents fit safely inside Qwen3 context budget.
    - Hybrid RAG retrieval mode when selected knowledge exceeds the direct token budget.
    """
    settings = get_settings()
    direct_budget = max(800, settings.ollama_num_ctx - reserved_tokens)

    q = actor.apply_owner_filter(db.query(Document), Document).filter(
        Document.workspace_id == workspace_id,
        Document.status == "completed",
    )
    if document_ids is not None:
        if len(document_ids) == 0:
            return PreparedContext(
                mode="empty",
                context_text="",
                evidence=[],
                total_tokens_estimate=0,
                metrics={},
            )
        q = q.filter(Document.id.in_(document_ids))

    docs = q.order_by(Document.created_at.asc()).all()
    if not docs:
        return PreparedContext(
            mode="empty",
            context_text="",
            evidence=[],
            total_tokens_estimate=0,
            metrics={},
        )

    total_tokens = sum(d.token_estimate for d in docs)

    # Direct context mode for short inputs / small workspaces
    if total_tokens <= direct_budget:
        evidence: list[EvidenceItem] = []
        blocks: list[str] = []
        for idx, doc in enumerate(docs, start=1):
            label = f"S{idx}"
            evidence.append(
                EvidenceItem(
                    label=label,
                    document_id=doc.id,
                    chunk_id=None,
                    document_title=doc.title,
                    source_type=doc.source_type,
                    source_url=doc.source_url,
                    page_number=None,
                    section_title=None,
                    paragraph_index=None,
                    content=doc.extracted_text,
                )
            )
            blocks.append(f"[{label}] Source: {doc.title}\n{doc.extracted_text}")

        return PreparedContext(
            mode="direct",
            context_text="\n\n---\n\n".join(blocks),
            evidence=evidence,
            total_tokens_estimate=total_tokens,
            metrics={"embed_ms": 0.0, "retrieval_ms": 0.0},
        )

    # Retrieval mode for larger documents / workspaces
    chunks: list[RetrievedChunk]
    chunks, metrics = hybrid_retrieve(
        db=db,
        actor=actor,
        query=query,
        workspace_id=workspace_id,
        document_ids=document_ids,
        top_k=top_k,
        expand_neighbors=True,
    )

    evidence = []
    blocks = []
    running_tokens = 0
    for idx, ch in enumerate(chunks, start=1):
        est = max(1, (len(ch.content) + 3) // 4)
        if running_tokens + est > direct_budget and evidence:
            break
        label = f"S{idx}"
        evidence.append(
            EvidenceItem(
                label=label,
                document_id=ch.document_id,
                chunk_id=ch.chunk_id,
                document_title=ch.document_title,
                source_type=ch.source_type,
                source_url=ch.source_url,
                page_number=ch.page_number,
                section_title=ch.section_title,
                paragraph_index=ch.paragraph_index,
                content=ch.content,
            )
        )
        loc_parts = [f"Source: {ch.document_title}"]
        if ch.page_number is not None:
            loc_parts.append(f"Page {ch.page_number}")
        if ch.section_title:
            loc_parts.append(f"Section: {ch.section_title}")
        blocks.append(f"[{label}] ({', '.join(loc_parts)})\n{ch.content}")
        running_tokens += est

    return PreparedContext(
        mode="retrieval",
        context_text="\n\n---\n\n".join(blocks),
        evidence=evidence,
        total_tokens_estimate=running_tokens,
        metrics=metrics,
    )
