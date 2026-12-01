import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
import jwt
from fastapi import Depends, Header
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.exceptions import UnauthorizedError
from app.core.security import decode_access_token, hash_token
from app.db.models import GuestSession, User
from app.db.session import get_db

_bearer = HTTPBearer(auto_error=False)


@dataclass
class Actor:
    user: User | None = None
    guest_session: GuestSession | None = None

    @property
    def is_guest(self) -> bool:
        return self.guest_session is not None and self.user is None

    @property
    def owner_id(self) -> uuid.UUID:
        if self.user is not None:
            return self.user.id
        if self.guest_session is not None:
            return self.guest_session.id
        raise UnauthorizedError("No authenticated actor")

    def apply_owner_filter(self, query, model):
        if self.user is not None:
            return query.filter(model.user_id == self.user.id)
        if self.guest_session is not None:
            return query.filter(model.guest_session_id == self.guest_session.id)
        raise UnauthorizedError("No authenticated actor")

    def owner_kwargs(self) -> dict:
        if self.user is not None:
            return {"user_id": self.user.id, "guest_session_id": None}
        if self.guest_session is not None:
            return {"user_id": None, "guest_session_id": self.guest_session.id}
        raise UnauthorizedError("No authenticated actor")


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise UnauthorizedError("Missing bearer access token")
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, ValueError) as exc:
        raise UnauthorizedError("Invalid or expired access token") from exc

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise UnauthorizedError("User account not found or inactive")
    return user


def get_current_actor(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    x_guest_token: str | None = Header(default=None, alias="X-Guest-Token"),
    db: Session = Depends(get_db),
) -> Actor:
    if credentials and credentials.credentials:
        user = get_current_user(credentials=credentials, db=db)
        return Actor(user=user)

    if x_guest_token:
        token_h = hash_token(x_guest_token.strip())
        guest = (
            db.query(GuestSession)
            .filter(GuestSession.token_hash == token_h)
            .first()
        )
        if not guest:
            raise UnauthorizedError("Invalid guest session token")
        if guest.expires_at <= datetime.now(timezone.utc):
            raise UnauthorizedError("Guest session has expired")
        return Actor(guest_session=guest)

    raise UnauthorizedError("Authentication required (Bearer token or X-Guest-Token)")
