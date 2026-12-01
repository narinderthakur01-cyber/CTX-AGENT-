from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.providers.llm import get_llm_provider
from app.schemas.common import DBHealthResponse, HealthResponse

router = APIRouter(prefix="/health", tags=["health"])


@router.get("", response_model=HealthResponse)
def health_root() -> HealthResponse:
    settings = get_settings()
    return HealthResponse(status="ok", app=settings.app_name)


@router.get("/db", response_model=DBHealthResponse)
def health_db(db: Session = Depends(get_db)) -> DBHealthResponse:
    try:
        pg_ver = db.execute(text("SELECT version();")).scalar_one()
        vec_ver = db.execute(
            text("SELECT extversion FROM pg_extension WHERE extname = 'vector';")
        ).scalar_one_or_none()
        return DBHealthResponse(
            status="ok",
            postgres_version=pg_ver,
            pgvector_version=vec_ver,
        )
    except Exception as exc:
        return DBHealthResponse(status="unavailable", error=type(exc).__name__)


@router.get("/ai")
async def health_ai() -> dict[str, object]:
    provider = get_llm_provider()
    return await provider.health_check()


@router.get("/ready")
async def health_ready(db: Session = Depends(get_db)) -> dict[str, object]:
    db_info = health_db(db)
    ai_info = await health_ai()
    ready = db_info.status == "ok" and ai_info.get("status") in ("ok", "degraded")
    return {
        "status": "ready" if ready else "not_ready",
        "database": db_info.model_dump(),
        "ai": ai_info,
    }
