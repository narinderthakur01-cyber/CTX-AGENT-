import uuid
from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.api.deps import Actor, get_current_actor
from app.core.exceptions import ForbiddenError, NotFoundError
from app.db.models import Conversation, ConversationSource, Document
from app.db.session import get_db
from app.schemas.chat import (
    CitationResponse,
    ConversationCreate,
    ConversationDetailResponse,
    ConversationSummaryResponse,
    ConversationUpdate,
    MessageResponse,
    UpdateSourcesRequest,
)
from app.services.ingestion import get_owned_document, get_owned_workspace

router = APIRouter(prefix="/conversations", tags=["conversations"])


def get_owned_conversation(db: Session, actor: Actor, conversation_id: uuid.UUID) -> Conversation:
    conv = db.get(Conversation, conversation_id)
    if not conv:
        raise NotFoundError("Conversation not found.")
    if actor.user is not None and conv.user_id != actor.user.id:
        raise ForbiddenError("You do not have access to this conversation.")
    if actor.guest_session is not None and conv.guest_session_id != actor.guest_session.id:
        raise ForbiddenError("You do not have access to this conversation.")
    return conv


def _sync_sources(
    db: Session, actor: Actor, conv: Conversation, scope_mode: str, document_ids: list[uuid.UUID]
) -> None:
    db.query(ConversationSource).filter(ConversationSource.conversation_id == conv.id).delete(
        synchronize_session=False
    )
    conv.scope_mode = scope_mode
    if scope_mode in ("single", "selected") and document_ids:
        seen: set[uuid.UUID] = set()
        for doc_id in document_ids:
            if doc_id in seen:
                continue
            doc: Document = get_owned_document(db, actor, doc_id)
            if doc.workspace_id != conv.workspace_id:
                raise ForbiddenError("Document does not belong to this conversation's workspace.")
            seen.add(doc_id)
            db.add(ConversationSource(conversation_id=conv.id, document_id=doc_id))


def _to_summary(conv: Conversation) -> ConversationSummaryResponse:
    return ConversationSummaryResponse(
        id=conv.id,
        workspace_id=conv.workspace_id,
        title=conv.title,
        scope_mode=conv.scope_mode,
        selected_document_ids=[s.document_id for s in conv.sources],
        created_at=conv.created_at,
        updated_at=conv.updated_at,
    )


def message_to_response(msg) -> MessageResponse:
    cites = [
        CitationResponse(
            id=c.id,
            document_id=c.document_id,
            chunk_id=c.chunk_id,
            citation_label=c.citation_label,
            document_title=c.document_title,
            page_number=c.page_number,
            section_title=c.section_title,
            paragraph_index=c.paragraph_index,
            source_url=c.source_url,
            excerpt=c.excerpt,
            source_deleted=c.source_deleted or (c.document_id is None),
        )
        for c in msg.citations
    ]
    return MessageResponse(
        id=msg.id,
        conversation_id=msg.conversation_id,
        role=msg.role,
        content=msg.content,
        status=msg.status,
        routing_mode=msg.routing_mode,
        intent=msg.intent,
        calculations_json=msg.calculations_json or [],
        suggested_followups_json=msg.suggested_followups_json or [],
        latency_ms=msg.latency_ms,
        citations=cites,
        created_at=msg.created_at,
    )


@router.post("", response_model=ConversationSummaryResponse, status_code=201)
def create_conversation(
    payload: ConversationCreate,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> ConversationSummaryResponse:
    ws = get_owned_workspace(db, actor, payload.workspace_id)
    conv = Conversation(
        workspace_id=ws.id,
        **actor.owner_kwargs(),
        title=payload.title.strip(),
        scope_mode=payload.scope_mode,
    )
    db.add(conv)
    db.flush()
    _sync_sources(db, actor, conv, payload.scope_mode, payload.document_ids)
    db.commit()
    db.refresh(conv)
    return _to_summary(conv)


@router.get("", response_model=list[ConversationSummaryResponse])
def list_conversations(
    workspace_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> list[ConversationSummaryResponse]:
    q = actor.apply_owner_filter(db.query(Conversation), Conversation)
    if workspace_id is not None:
        get_owned_workspace(db, actor, workspace_id)
        q = q.filter(Conversation.workspace_id == workspace_id)
    convs = q.order_by(Conversation.updated_at.desc()).offset(offset).limit(limit).all()
    return [_to_summary(c) for c in convs]


@router.get("/{conversation_id}", response_model=ConversationDetailResponse)
def get_conversation(
    conversation_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> ConversationDetailResponse:
    conv = get_owned_conversation(db, actor, conversation_id)
    return ConversationDetailResponse(
        **_to_summary(conv).model_dump(),
        messages=[message_to_response(m) for m in conv.messages],
    )


@router.patch("/{conversation_id}", response_model=ConversationSummaryResponse)
def update_conversation(
    conversation_id: uuid.UUID,
    payload: ConversationUpdate,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> ConversationSummaryResponse:
    conv = get_owned_conversation(db, actor, conversation_id)
    if payload.title is not None:
        conv.title = payload.title.strip()
    if payload.scope_mode is not None:
        conv.scope_mode = payload.scope_mode
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return _to_summary(conv)


@router.put("/{conversation_id}/sources", response_model=ConversationSummaryResponse)
def update_conversation_sources(
    conversation_id: uuid.UUID,
    payload: UpdateSourcesRequest,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> ConversationSummaryResponse:
    conv = get_owned_conversation(db, actor, conversation_id)
    _sync_sources(db, actor, conv, payload.scope_mode, payload.document_ids)
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return _to_summary(conv)


@router.delete("/{conversation_id}")
def delete_conversation(
    conversation_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    conv = get_owned_conversation(db, actor, conversation_id)
    db.delete(conv)
    db.commit()
    return {"status": "deleted"}


@router.get("/{conversation_id}/export")
def export_conversation(
    conversation_id: uuid.UUID,
    format: str = Query(default="markdown", pattern="^(markdown|json)$"),
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    conv = get_owned_conversation(db, actor, conversation_id)
    if format == "json":
        return ConversationDetailResponse(
            **_to_summary(conv).model_dump(),
            messages=[message_to_response(m) for m in conv.messages],
        )

    lines = [f"# {conv.title}", ""]
    for msg in conv.messages:
        heading = "User" if msg.role == "user" else "ContextAI"
        lines.append(f"## {heading}")
        lines.append(msg.content)
        if msg.citations:
            lines.append("")
            lines.append("**Sources:**")
            for c in msg.citations:
                deleted_note = " *(source deleted)*" if (c.source_deleted or c.document_id is None) else ""
                lines.append(f"- [{c.citation_label}] {c.document_title}{deleted_note}")
        lines.append("")

    return PlainTextResponse("\n".join(lines), media_type="text/markdown")
