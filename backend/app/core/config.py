from functools import lru_cache
from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

_ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(_ROOT_ENV) if _ROOT_ENV.exists() else ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "ContextAI"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"

    # Database
    database_url: str = Field(..., alias="DATABASE_URL")
    db_pool_size: int = 5
    db_max_overflow: int = 5
    db_connect_timeout: int = 15
    doh_timeout_seconds: float = 5.0

    # LLM
    llm_provider: str = "local"
    ollama_host: str = "http://localhost:11434"
    ollama_model: str = "qwen3:1.7b"
    ollama_timeout_seconds: float = 60.0
    ollama_max_concurrency: int = 1
    ollama_num_ctx: int = 4096
    ollama_num_predict: int = 768

    # Optional Hosted LLM (for production)
    hosted_llm_base_url: str = ""
    hosted_llm_api_key: str = ""
    hosted_llm_model: str = ""

    # Embeddings
    embedding_provider: str = "local"
    embedding_model: str = "intfloat/multilingual-e5-small"
    embedding_dimension: int = 384
    embedding_batch_size: int = 16

    # Security / JWT
    jwt_secret_key: str = "dev-only-contextai-secret-change-in-production-32bytes"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 14
    password_reset_expire_minutes: int = 30

    # Limits & CORS
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    max_upload_mb: int = 15
    max_url_bytes: int = 2_000_000
    guest_max_documents: int = 5
    guest_max_messages: int = 30
    guest_session_ttl_hours: int = 24
    rate_limit_per_minute: int = 60

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
