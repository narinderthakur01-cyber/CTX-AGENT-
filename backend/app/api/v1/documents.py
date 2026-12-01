import uuid
from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import Actor, get_current_actor
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.db.models import Document, IngestionJob
from app.db.session import get_db
from app.schemas.knowledge import (
    AddUrlRequest,
    DocumentPreviewResponse,
    DocumentResponse,
    DocumentUpdateRequest,
    IngestionStatusResponse,
    PasteTextRequest,
)
from app.services.extractors import (
    extract_from_docx_bytes,
    extract_from_pdf_bytes,
    extract_from_plain_text,
    extract_from_txt_bytes,
    fetch_and_extract_url,
    sanitize_filename,
)
from app.services.ingestion import (
    create_and_ingest_document,
    get_owned_document,
    get_owned_workspace,
    reindex_document,
)

router = APIRouter(prefix="/documents", tags=["documents"])


@router.post("/text", response_model=DocumentResponse, status_code=201)
def add_pasted_text(
    payload: PasteTextRequest,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    ws = get_owned_workspace(db, actor, payload.workspace_id)
    extraction = extract_from_plain_text(payload.content, title=payload.title)
    doc = create_and_ingest_document(db, actor, ws, source_type="text", extraction=extraction)
    return DocumentResponse.model_validate(doc)


@router.post("/url", response_model=DocumentResponse, status_code=201)
def add_url_source(
    payload: AddUrlRequest,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    ws = get_owned_workspace(db, actor, payload.workspace_id)
    settings = get_settings()
    extraction = fetch_and_extract_url(
        payload.url,
        custom_title=payload.title,
        max_bytes=settings.max_url_bytes,
    )
    doc = create_and_ingest_document(
        db,
        actor,
        ws,
        source_type="url",
        extraction=extraction,
        source_url=extraction.metadata.get("retrieved_url", payload.url),
    )
    return DocumentResponse.model_validate(doc)


@router.post("/upload", response_model=list[DocumentResponse], status_code=201)
async def upload_files(
    workspace_id: uuid.UUID = Form(...),
    files: list[UploadFile] = File(...),
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> list[DocumentResponse]:
    ws = get_owned_workspace(db, actor, workspace_id)
    settings = get_settings()
    max_mb = 5 if actor.is_guest else settings.max_upload_mb
    max_bytes = max_mb * 1024 * 1024

    created: list[DocumentResponse] = []
    for file in files:
        filename = sanitize_filename(file.filename or "upload.txt")
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        if ext not in ("txt", "pdf", "docx"):
            raise AppError(
                f"Unsupported file type '.{ext}'. Allowed: .txt, .pdf, .docx",
                status_code=422,
                code="unsupported_file_type",
            )
        raw_bytes = await file.read()
        if not raw_bytes:
            raise AppError(f"Uploaded file '{filename}' is empty.", status_code=422, code="empty_file")
        if len(raw_bytes) > max_bytes:
            raise AppError(
                f"File '{filename}' exceeds {max_mb} MB limit.",
                status_code=413,
                code="file_too_large",
            )

        if ext == "txt":
            extraction = extract_from_txt_bytes(raw_bytes, filename)
        elif ext == "pdf":
            extraction = extract_from_pdf_bytes(raw_bytes, filename)
        else:
            extraction = extract_from_docx_bytes(raw_bytes, filename)

        doc = create_and_ingest_document(
            db,
            actor,
            ws,
            source_type=ext,
            extraction=extraction,
            original_filename=filename,
        )
        created.append(DocumentResponse.model_validate(doc))

    return created


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    workspace_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> list[DocumentResponse]:
    q = actor.apply_owner_filter(db.query(Document), Document)
    if workspace_id is not None:
        get_owned_workspace(db, actor, workspace_id)
        q = q.filter(Document.workspace_id == workspace_id)
    docs = q.order_by(Document.created_at.desc()).offset(offset).limit(limit).all()
    return [DocumentResponse.model_validate(d) for d in docs]


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document(
    document_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    doc = get_owned_document(db, actor, document_id)
    return DocumentResponse.model_validate(doc)


@router.get("/{document_id}/preview", response_model=DocumentPreviewResponse)
def preview_document(
    document_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> DocumentPreviewResponse:
    doc = get_owned_document(db, actor, document_id)
    return DocumentPreviewResponse(
        id=doc.id,
        title=doc.title,
        source_type=doc.source_type,
        source_url=doc.source_url,
        extracted_text=doc.extracted_text,
        char_count=doc.char_count,
    )


@router.patch("/{document_id}", response_model=DocumentResponse)
def update_document(
    document_id: uuid.UUID,
    payload: DocumentUpdateRequest,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    doc = get_owned_document(db, actor, document_id)
    if payload.title is not None:
        doc.title = payload.title.strip()

    if payload.content is not None:
        doc = reindex_document(db, doc, new_text=payload.content)
    elif payload.append_content is not None:
        combined = f"{doc.extracted_text}\n\n{payload.append_content.strip()}".strip()
        doc = reindex_document(db, doc, new_text=combined)
    else:
        db.add(doc)
        db.commit()
        db.refresh(doc)

    return DocumentResponse.model_validate(doc)


@router.post("/{document_id}/reprocess", response_model=DocumentResponse)
def reprocess_document(
    document_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    doc = get_owned_document(db, actor, document_id)
    doc = reindex_document(db, doc)
    return DocumentResponse.model_validate(doc)


@router.get("/{document_id}/status", response_model=IngestionStatusResponse)
def get_ingestion_status(
    document_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> IngestionStatusResponse:
    doc = get_owned_document(db, actor, document_id)
    job = (
        db.query(IngestionJob)
        .filter(IngestionJob.document_id == doc.id)
        .order_by(IngestionJob.created_at.desc())
        .first()
    )
    return IngestionStatusResponse(
        document_id=doc.id,
        status=doc.status,
        total_chunks=job.total_chunks if job else doc.chunk_count,
        processed_chunks=job.processed_chunks if job else doc.chunk_count,
        extraction_ms=job.extraction_ms if job else None,
        embedding_ms=job.embedding_ms if job else None,
        error_message=doc.error_message,
    )


@router.delete("/{document_id}")
def delete_document(
    document_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    doc = get_owned_document(db, actor, document_id)
    db.delete(doc)
    db.commit()
    return {"status": "deleted"}
