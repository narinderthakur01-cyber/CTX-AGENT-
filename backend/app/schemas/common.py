from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    app: str
    version: str = "1.0.0"


class DBHealthResponse(BaseModel):
    status: str
    postgres_version: str | None = None
    pgvector_version: str | None = None
    sslmode: str = "verify-full"
    error: str | None = None
