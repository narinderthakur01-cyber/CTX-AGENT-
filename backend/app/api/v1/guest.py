from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import Actor, get_current_actor
from app.core.config import get_settings
from app.core.exceptions import ForbiddenError
from app.core.rate_limit import enforce_rate_limit
from app.core.security import generate_opaque_token, hash_token
from app.db.models import GuestSession, Workspace
from app.db.session import get_db
from app.schemas.auth import GuestSessionResponse

router = APIRouter(prefix="/guest", tags=["guest"])


@router.post("/sessions", response_model=GuestSessionResponse, status_code=201)
def create_guest_session(request: Request, db: Session = Depends(get_db)) -> GuestSessionResponse:
    enforce_rate_limit(request, scope="guest_create", limit=20)
    settings = get_settings()

    # Opportunistic cleanup of expired guest sessions
    now = datetime.now(timezone.utc)
    db.query(GuestSession).filter(GuestSession.expires_at <= now).delete(synchronize_session=False)

    raw_token = generate_opaque_token(32)
    guest = GuestSession(
        token_hash=hash_token(raw_token),
        expires_at=now + timedelta(hours=settings.guest_session_ttl_hours),
    )
    db.add(guest)
    db.flush()

    ws = Workspace(
        guest_session_id=guest.id,
        name="Guest Workspace",
        description="Temporary workspace for your guest session.",
    )
    db.add(ws)
    db.commit()
    db.refresh(guest)
    db.refresh(ws)

    return GuestSessionResponse(
        session_id=guest.id,
        guest_token=raw_token,
        workspace_id=ws.id,
        document_count=guest.document_count,
        message_count=guest.message_count,
        max_documents=settings.guest_max_documents,
        max_messages=settings.guest_max_messages,
        expires_at=guest.expires_at,
    )


@router.get("/sessions/current", response_model=GuestSessionResponse)
def get_guest_session(
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> GuestSessionResponse:
    if not actor.is_guest or not actor.guest_session:
        raise ForbiddenError("Only guest sessions can access this endpoint.")
    settings = get_settings()
    ws = (
        db.query(Workspace)
        .filter(Workspace.guest_session_id == actor.guest_session.id)
        .first()
    )
    return GuestSessionResponse(
        session_id=actor.guest_session.id,
        workspace_id=ws.id if ws else None,
        document_count=actor.guest_session.document_count,
        message_count=actor.guest_session.message_count,
        max_documents=settings.guest_max_documents,
        max_messages=settings.guest_max_messages,
        expires_at=actor.guest_session.expires_at,
    )


@router.delete("/sessions/current")
def end_guest_session(
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    if not actor.is_guest or not actor.guest_session:
        raise ForbiddenError("Only guest sessions can access this endpoint.")
    db.delete(actor.guest_session)
    db.commit()
    return {"status": "guest_session_deleted"}
