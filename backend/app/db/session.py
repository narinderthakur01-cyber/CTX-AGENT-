from collections.abc import Generator
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings
from app.db.connectivity import build_neon_engine


class Base(DeclarativeBase):
    pass


_settings = get_settings()
engine = build_neon_engine(
    raw_url=_settings.database_url,
    pool_size=_settings.db_pool_size,
    max_overflow=_settings.db_max_overflow,
    connect_timeout=_settings.db_connect_timeout,
    doh_timeout=_settings.doh_timeout_seconds,
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
