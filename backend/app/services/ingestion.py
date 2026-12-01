import uuid
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from app.api.deps import Actor
from app.core.config import get_settings
from app.core.exceptions import AppError, ForbiddenError, NotFoundError
from app.db.models import Document, DocumentChunk, IngestionJob, Workspace
from app.providers.embeddings import get_embedding_provider
from app.services.chunking import chunk_sections, estimate_tokens
from app.services.extractors import (
    ExtractionResult,
    compute_content_hash,
    extract_from_plain_text,
)


def get_owned_workspace(db: Session, actor: Actor, workspace_id: uuid.UUID) -> Workspace:
    ws = db.get(Workspace, workspace_id)
    if not ws:
        raise NotFoundError("Workspace not found.")
    if actor.user is not None and ws.user_id != actor.user.id:
        raise ForbiddenError("You do not have access to this workspace.")
    if actor.guest_session is not None and ws.guest_session_id != actor.guest_session.id:
        raise ForbiddenError("You do not have access to this workspace.")
    return ws


def get_owned_document(db: Session, actor: Actor, document_id: uuid.UUID) -> Document:
    doc = db.get(Document, document_id)
    if not doc:
        raise NotFoundError("Document not found.")
    if actor.user is not None and doc.user_id != actor.user.id:
        raise ForbiddenError("You do not have access to this document.")
    if actor.guest_session is not None and doc.guest_session_id != actor.guest_session.id:
        raise ForbiddenError("You do not have access to this document.")
    return doc


def enforce_guest_document_limit(actor: Actor) -> None:
    if actor.is_guest and actor.guest_session is not None:
        settings = get_settings()
        if actor.guest_session.document_count >= settings.guest_max_documents:
            raise ForbiddenError(
                f"Guest limit reached ({settings.guest_max_documents} documents). "
                "Create a free account to upload more documents."
            )


def create_and_ingest_document(
    db: Session,
    actor: Actor,
    workspace: Workspace,
    source_type: str,
    extraction: ExtractionResult,
    source_url: str | None = None,
    original_filename: str | None = None,
) -> Document:
    enforce_guest_document_limit(actor)
    content_hash = compute_content_hash(extraction.full_text)

    # Duplicate detection within the same workspace
    existing = (
        db.query(Document)
        .filter(
            Document.workspace_id == workspace.id,
            Document.content_hash == content_hash,
        )
        .first()
    )
    if existing:
        raise AppError(
            f"Duplicate content detected: matches existing document '{existing.title}'.",
            status_code=409,
            code="duplicate_document",
        )

    doc = Document(
        workspace_id=workspace.id,
        **actor.owner_kwargs(),
        title=extraction.title,
        source_type=source_type,
        source_url=source_url,
        original_filename=original_filename,
        content_hash=content_hash,
        extracted_text=extraction.full_text,
        char_count=len(extraction.full_text),
        token_estimate=estimate_tokens(extraction.full_text),
        status="processing",
        metadata_json=extraction.metadata,
    )
    db.add(doc)
    db.flush()

    job = IngestionJob(
        document_id=doc.id,
        status="processing",
        extraction_ms=extraction.extraction_ms,
        started_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.flush()

    _index_document_chunks(db, doc, job, extraction)

    if actor.is_guest and actor.guest_session is not None:
        actor.guest_session.document_count += 1
        db.add(actor.guest_session)

    db.commit()
    db.refresh(doc)
    return doc


def reindex_document(db: Session, doc: Document, new_text: str | None = None) -> Document:
    text_to_use = new_text if new_text is not None else doc.extracted_text
    extraction = extract_from_plain_text(
        text_to_use,
        title=doc.title,
        metadata=doc.metadata_json,
    )
    doc.extracted_text = extraction.full_text
    doc.content_hash = compute_content_hash(extraction.full_text)
    doc.char_count = len(extraction.full_text)
    doc.token_estimate = estimate_tokens(extraction.full_text)
    doc.status = "processing"
    doc.error_message = None

    # Invalidate old chunks before inserting new ones
    db.query(DocumentChunk).filter(DocumentChunk.document_id == doc.id).delete(
        synchronize_session=False
    )
    db.flush()

    job = IngestionJob(
        document_id=doc.id,
        status="processing",
        extraction_ms=extraction.extraction_ms,
        started_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.flush()

    _index_document_chunks(db, doc, job, extraction)
    db.commit()
    db.refresh(doc)
    return doc


def _index_document_chunks(
    db: Session,
    doc: Document,
    job: IngestionJob,
    extraction: ExtractionResult,
) -> None:
    pieces = chunk_sections(extraction.sections)
    owner = {"user_id": doc.user_id, "guest_session_id": doc.guest_session_id}

    try:
        provider = get_embedding_provider()
        vectors, embed_ms = provider.embed_passages([p.content for p in pieces])
    except Exception as exc:
        doc.status = "failed"
        doc.error_message = str(exc)
        job.status = "failed"
        job.error_message = str(exc)
        job.completed_at = datetime.now(timezone.utc)
        db.add(doc)
        db.add(job)
        db.commit()
        raise

    for piece, vec in zip(pieces, vectors):
        db.add(
            DocumentChunk(
                document_id=doc.id,
                workspace_id=doc.workspace_id,
                **owner,
                chunk_index=piece.chunk_index,
                content=piece.content,
                embedding=vec,
                page_number=piece.page_number,
                section_title=piece.section_title,
                paragraph_index=piece.paragraph_index,
                start_offset=piece.start_offset,
                end_offset=piece.end_offset,
                token_estimate=piece.token_estimate,
            )
        )

    doc.chunk_count = len(pieces)
    doc.embedding_model = provider.model_name
    doc.status = "completed"
    doc.error_message = None
    job.total_chunks = len(pieces)
    job.processed_chunks = len(pieces)
    job.embedding_ms = embed_ms
    job.status = "completed"
    job.completed_at = datetime.now(timezone.utc)
