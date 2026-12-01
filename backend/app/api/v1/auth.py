import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.exceptions import AppError, UnauthorizedError
from app.core.rate_limit import enforce_rate_limit
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.db.models import PasswordResetToken, RefreshToken, User, Workspace
from app.db.session import get_db
from app.schemas.auth import (
    AuthTokensResponse,
    ForgotPasswordRequest,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UpdateProfileRequest,
    UserResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _issue_token_pair(db: Session, user: User, family_id: uuid.UUID | None = None) -> AuthTokensResponse:
    settings = get_settings()
    access_token, expires_in = create_access_token(user.id)
    raw_refresh = generate_opaque_token(48)
    fam = family_id or uuid.uuid4()
    rt = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(raw_refresh),
        family_id=fam,
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(rt)
    db.commit()
    return AuthTokensResponse(
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=expires_in,
        user=UserResponse.model_validate(user),
    )


@router.post("/register", response_model=AuthTokensResponse, status_code=201)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)) -> AuthTokensResponse:
    enforce_rate_limit(request, scope="auth_register", limit=20)
    email = payload.email.lower().strip()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise AppError("An account with this email already exists.", status_code=409, code="email_exists")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()

    default_ws = Workspace(
        user_id=user.id,
        name="Personal Knowledge",
        description="Default workspace for your documents and conversations.",
    )
    db.add(default_ws)
    db.commit()
    db.refresh(user)
    return _issue_token_pair(db, user)


@router.post("/login", response_model=AuthTokensResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)) -> AuthTokensResponse:
    enforce_rate_limit(request, scope="auth_login", limit=30)
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise UnauthorizedError("Invalid email or password.")
    if not user.is_active:
        raise UnauthorizedError("Account is disabled.")
    return _issue_token_pair(db, user)


@router.post("/refresh", response_model=AuthTokensResponse)
def refresh_tokens(payload: RefreshRequest, request: Request, db: Session = Depends(get_db)) -> AuthTokensResponse:
    enforce_rate_limit(request, scope="auth_refresh", limit=60)
    token_h = hash_token(payload.refresh_token)
    rt = db.query(RefreshToken).filter(RefreshToken.token_hash == token_h).first()
    if not rt:
        raise UnauthorizedError("Invalid refresh token.")

    now = datetime.now(timezone.utc)
    if rt.revoked_at is not None:
        # Refresh token reuse detected -> revoke entire token family
        db.query(RefreshToken).filter(
            RefreshToken.family_id == rt.family_id,
            RefreshToken.revoked_at.is_(None),
        ).update({"revoked_at": now})
        db.commit()
        raise UnauthorizedError("Refresh token reuse detected. Please log in again.")

    if rt.expires_at <= now:
        raise UnauthorizedError("Refresh token has expired.")

    user = db.get(User, rt.user_id)
    if not user or not user.is_active:
        raise UnauthorizedError("User account not found or inactive.")

    rt.revoked_at = now
    db.add(rt)
    return _issue_token_pair(db, user, family_id=rt.family_id)


@router.post("/logout")
def logout(payload: LogoutRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    token_h = hash_token(payload.refresh_token)
    rt = db.query(RefreshToken).filter(RefreshToken.token_hash == token_h).first()
    if rt and rt.revoked_at is None:
        rt.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return {"status": "logged_out"}


@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)
) -> dict[str, object]:
    enforce_rate_limit(request, scope="auth_forgot", limit=10)
    settings = get_settings()
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()

    dev_token: str | None = None
    if user:
        raw_token = generate_opaque_token(32)
        prt = PasswordResetToken(
            user_id=user.id,
            token_hash=hash_token(raw_token),
            expires_at=datetime.now(timezone.utc)
            + timedelta(minutes=settings.password_reset_expire_minutes),
        )
        db.add(prt)
        db.commit()
        if settings.app_env == "development":
            dev_token = raw_token

    response: dict[str, object] = {
        "status": "ok",
        "message": (
            "If an account exists for that email, a password reset token has been generated. "
            "Email delivery (SMTP) is not configured in this environment."
        ),
        "email_delivery_configured": False,
    }
    if dev_token is not None:
        response["dev_reset_token"] = dev_token
    return response


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)) -> dict[str, str]:
    token_h = hash_token(payload.token)
    now = datetime.now(timezone.utc)
    prt = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == token_h).first()
    if not prt or prt.used_at is not None or prt.expires_at <= now:
        raise AppError("Invalid or expired password reset token.", status_code=400, code="invalid_reset_token")

    user = db.get(User, prt.user_id)
    if not user:
        raise AppError("User not found.", status_code=404, code="not_found")

    user.password_hash = hash_password(payload.new_password)
    prt.used_at = now
    # Revoke all active refresh tokens on password reset
    db.query(RefreshToken).filter(
        RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None)
    ).update({"revoked_at": now})
    db.commit()
    return {"status": "password_reset_success"}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.preferred_theme is not None:
        current_user.preferred_theme = payload.preferred_theme
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return UserResponse.model_validate(current_user)
