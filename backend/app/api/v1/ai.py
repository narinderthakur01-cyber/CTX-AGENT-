import uuid
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.agent.graph import run_context_agent
from app.api.deps import Actor, get_current_actor
from app.api.v1.conversations import _sync_sources, get_owned_conversation, message_to_response
from app.core.config import get_settings
from app.core.exceptions import AppError, ForbiddenError, NotFoundError
from app.core.rate_limit import enforce_rate_limit
from app.db.models import Citation, Conversation, GuestSession, Message
from app.db.session import SessionLocal, get_db
from app.schemas.chat import AskRequest, AskResponse, CitationResponse, SmartActionRequest
from app.services.context_builder import EvidenceItem
from app.services.ingestion import get_owned_workspace

router = APIRouter(prefix="/ai", tags=["ai"])

_ACTION_PROMPTS = {
    "summarize": "Provide a clear, structured summary of the selected knowledge.",
    "insights": "Extract the key insights, findings, and important relationships from the selected knowledge.",
    "compare": "Compare the selected documents, highlighting similarities, differences, and any contradictions.",
    "questions": "Generate 5 insightful factual, conceptual, and reasoning questions based on the selected knowledge.",
    "extract": "Extract key structured facts (dates, names, numbers, locations, and entities) from the selected knowledge.",
}


def _enforce_guest_message_limit(actor: Actor) -> None:
    if actor.is_guest and actor.guest_session is not None:
        settings = get_settings()
        if actor.guest_session.message_count >= settings.guest_max_messages:
            raise ForbiddenError(
                f"Guest message limit reached ({settings.guest_max_messages} messages). "
                "Create a free account to continue."
            )


def _resolve_doc_ids(conv: Conversation) -> list[uuid.UUID] | None:
    if conv.scope_mode == "workspace":
        return None
    return [s.document_id for s in conv.sources]


async def _execute_and_persist(
    db: Session,
    actor: Actor,
    conv: Conversation,
    question: str,
    action_mode: str = "auto",
) -> AskResponse:
    _enforce_guest_message_limit(actor)

    # Bounded conversation history (last 6 messages, truncated)
    history = [
        {"role": m.role, "content": m.content[:400]}
        for m in conv.messages[-6:]
    ]
    conv_id = conv.id
    workspace_id = conv.workspace_id
    doc_ids = _resolve_doc_ids(conv)
    should_update_title = conv.title == "New Conversation" and len(conv.messages) == 0
    guest_session_id = actor.guest_session.id if (actor.is_guest and actor.guest_session is not None) else None

    # Release the DB connection before slow Ollama CPU inference so Neon pooled
    # connections are never held idle-in-transaction across LLM calls.
    db.commit()
    db.close()

    state = await run_context_agent(
        db=None,
        actor=actor,
        question=question,
        workspace_id=workspace_id,
        document_ids=doc_ids,
        conversation_history=history,
        action_mode=action_mode,
    )

    metrics = state.get("metrics") or {}
    with SessionLocal() as write_db:
        conv_row = write_db.get(Conversation, conv_id)
        if conv_row is None:
            raise NotFoundError("Conversation not found.")

        user_msg = Message(
            conversation_id=conv_id,
            role="user",
            content=question,
        )
        write_db.add(user_msg)
        write_db.flush()

        if should_update_title:
            conv_row.title = question.strip()[:80] or "New Conversation"

        assistant_msg = Message(
            conversation_id=conv_id,
            role="assistant",
            content=state.get("answer", ""),
            status=state.get("status", "ANSWERED"),
            routing_mode=state.get("routing_mode"),
            intent=state.get("intent"),
            calculations_json=state.get("calculations") or [],
            suggested_followups_json=state.get("suggested_followups") or [],
            metadata_json={"metrics": metrics},
            latency_ms=metrics.get("total_ms"),
        )
        write_db.add(assistant_msg)
        write_db.flush()

        evidence_map: dict[str, EvidenceItem] = {
            ev.label: ev for ev in (state.get("evidence") or [])
        }
        for lbl in state.get("cited_labels") or []:
            ev = evidence_map.get(lbl)
            if not ev:
                continue
            write_db.add(
                Citation(
                    message_id=assistant_msg.id,
                    document_id=ev.document_id,
                    chunk_id=ev.chunk_id,
                    citation_label=ev.label,
                    document_title=ev.document_title,
                    page_number=ev.page_number,
                    section_title=ev.section_title,
                    paragraph_index=ev.paragraph_index,
                    source_url=ev.source_url,
                    excerpt=ev.content[:1000],
                    source_deleted=False,
                )
            )

        if guest_session_id is not None:
            gs = write_db.get(GuestSession, guest_session_id)
            if gs is not None:
                gs.message_count += 1
                write_db.add(gs)

        write_db.add(conv_row)
        write_db.commit()
        write_db.refresh(user_msg)
        write_db.refresh(assistant_msg)

        return AskResponse(
            conversation_id=conv_id,
            user_message=message_to_response(user_msg),
            assistant_message=message_to_response(assistant_msg),
        )


@router.post("/ask", response_model=AskResponse)
async def ask_question(
    payload: AskRequest,
    request: Request,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> AskResponse:
    enforce_rate_limit(request, scope="ai_ask", limit=30)

    if payload.conversation_id is not None:
        conv = get_owned_conversation(db, actor, payload.conversation_id)
        if payload.document_ids is not None or payload.scope_mode is not None:
            mode = payload.scope_mode or ("selected" if payload.document_ids else conv.scope_mode)
            _sync_sources(db, actor, conv, mode, payload.document_ids or [])
            db.flush()
    else:
        if payload.workspace_id is None:
            raise AppError(
                "Either conversation_id or workspace_id must be provided.",
                status_code=422,
                code="missing_scope",
            )
        ws = get_owned_workspace(db, actor, payload.workspace_id)
        mode = payload.scope_mode or ("selected" if payload.document_ids else "workspace")
        conv = Conversation(
            workspace_id=ws.id,
            **actor.owner_kwargs(),
            title="New Conversation",
            scope_mode=mode,
        )
        db.add(conv)
        db.flush()
        if payload.document_ids:
            _sync_sources(db, actor, conv, mode, payload.document_ids)
            db.flush()

    return await _execute_and_persist(db, actor, conv, payload.question.strip(), action_mode="auto")


@router.post("/smart-action", response_model=AskResponse)
async def execute_smart_action(
    payload: SmartActionRequest,
    request: Request,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> AskResponse:
    enforce_rate_limit(request, scope="ai_smart", limit=30)
    conv = get_owned_conversation(db, actor, payload.conversation_id)
    question = payload.prompt.strip() if payload.prompt else _ACTION_PROMPTS[payload.action]
    return await _execute_and_persist(db, actor, conv, question, action_mode=payload.action)


@router.post("/messages/{message_id}/regenerate", response_model=AskResponse)
async def regenerate_answer(
    message_id: uuid.UUID,
    request: Request,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> AskResponse:
    enforce_rate_limit(request, scope="ai_regen", limit=20)
    msg = db.get(Message, message_id)
    if not msg:
        raise NotFoundError("Message not found.")
    conv = get_owned_conversation(db, actor, msg.conversation_id)

    # Find the user prompt for this message
    if msg.role == "user":
        prompt_text = msg.content
    else:
        prev_user = (
            db.query(Message)
            .filter(
                Message.conversation_id == conv.id,
                Message.role == "user",
                Message.created_at <= msg.created_at,
            )
            .order_by(Message.created_at.desc())
            .first()
        )
        if not prev_user:
            raise AppError("No user prompt found to regenerate from.", status_code=400, code="no_prompt")
        prompt_text = prev_user.content

    return await _execute_and_persist(db, actor, conv, prompt_text, action_mode="auto")


@router.get("/messages/{message_id}/citations", response_model=list[CitationResponse])
def get_message_citations(
    message_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> list[CitationResponse]:
    msg = db.get(Message, message_id)
    if not msg:
        raise NotFoundError("Message not found.")
    get_owned_conversation(db, actor, msg.conversation_id)
    return message_to_response(msg).citations
