import uuid
from datetime import datetime
from pydantic import BaseModel, Field


class WorkspaceCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=1000)


class WorkspaceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=1000)


class WorkspaceResponse(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    document_count: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class PasteTextRequest(BaseModel):
    workspace_id: uuid.UUID
    title: str = Field(..., min_length=1, max_length=255)
    content: str = Field(..., min_length=1, max_length=2_000_000)


class AddUrlRequest(BaseModel):
    workspace_id: uuid.UUID
    url: str = Field(..., min_length=8, max_length=2048)
    title: str | None = Field(default=None, max_length=255)


class DocumentUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    content: str | None = Field(default=None, min_length=1, max_length=2_000_000)
    append_content: str | None = Field(default=None, min_length=1, max_length=1_000_000)


class DocumentResponse(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    title: str
    source_type: str
    source_url: str | None
    original_filename: str | None
    char_count: int
    token_estimate: int
    chunk_count: int
    embedding_model: str | None = None
    status: str
    error_message: str | None
    metadata_json: dict
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DocumentPreviewResponse(BaseModel):
    id: uuid.UUID
    title: str
    source_type: str
    source_url: str | None
    extracted_text: str
    char_count: int
    preview_note: str = "Source preview displays extracted text stored in PostgreSQL."


class IngestionStatusResponse(BaseModel):
    document_id: uuid.UUID
    status: str
    total_chunks: int
    processed_chunks: int
    extraction_ms: float | None
    embedding_ms: float | None
    error_message: str | None
