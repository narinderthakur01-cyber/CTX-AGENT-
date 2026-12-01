from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import Actor, get_current_actor
from app.api.v1.conversations import get_owned_conversation
from app.core.exceptions import NotFoundError
from app.db.models import Feedback, Message
from app.db.session import get_db
from app.schemas.chat import FeedbackRequest, FeedbackResponse

router = APIRouter(prefix="/feedback", tags=["feedback"])


@router.post("", response_model=FeedbackResponse)
def submit_feedback(
    payload: FeedbackRequest,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> FeedbackResponse:
    msg = db.get(Message, payload.message_id)
    if not msg:
        raise NotFoundError("Message not found.")
    get_owned_conversation(db, actor, msg.conversation_id)

    q = db.query(Feedback).filter(Feedback.message_id == msg.id)
    if actor.user is not None:
        q = q.filter(Feedback.user_id == actor.user.id)
    else:
        q = q.filter(Feedback.guest_session_id == actor.guest_session.id)

    existing = q.first()
    if existing:
        existing.rating = payload.rating
        existing.comment = payload.comment
        db.add(existing)
        db.commit()
        db.refresh(existing)
        return FeedbackResponse.model_validate(existing)

    fb = Feedback(
        message_id=msg.id,
        **actor.owner_kwargs(),
        rating=payload.rating,
        comment=payload.comment,
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return FeedbackResponse.model_validate(fb)
