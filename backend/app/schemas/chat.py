import uuid
from datetime import datetime
from pydantic import BaseModel, Field


class ConversationCreate(BaseModel):
    workspace_id: uuid.UUID
    title: str = Field(default="New Conversation", min_length=1, max_length=200)
    scope_mode: str = Field(default="workspace", pattern="^(single|selected|workspace)$")
    document_ids: list[uuid.UUID] = Field(default_factory=list)


class ConversationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    scope_mode: str | None = Field(default=None, pattern="^(single|selected|workspace)$")


class UpdateSourcesRequest(BaseModel):
    scope_mode: str = Field(..., pattern="^(single|selected|workspace)$")
    document_ids: list[uuid.UUID] = Field(default_factory=list)


class CitationResponse(BaseModel):
    id: uuid.UUID
    document_id: uuid.UUID | None
    chunk_id: uuid.UUID | None
    citation_label: str
    document_title: str
    page_number: int | None
    section_title: str | None
    paragraph_index: int | None
    source_url: str | None
    excerpt: str
    source_deleted: bool

    model_config = {"from_attributes": True}


class MessageResponse(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    role: str
    content: str
    status: str | None
    routing_mode: str | None
    intent: str | None
    calculations_json: list = Field(default_factory=list)
    suggested_followups_json: list = Field(default_factory=list)
    latency_ms: float | None
    citations: list[CitationResponse] = Field(default_factory=list)
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationSummaryResponse(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    title: str
    scope_mode: str
    selected_document_ids: list[uuid.UUID] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class ConversationDetailResponse(ConversationSummaryResponse):
    messages: list[MessageResponse] = Field(default_factory=list)


class AskRequest(BaseModel):
    conversation_id: uuid.UUID | None = None
    workspace_id: uuid.UUID | None = None
    question: str = Field(..., min_length=1, max_length=4000)
    document_ids: list[uuid.UUID] | None = None
    scope_mode: str | None = Field(default=None, pattern="^(single|selected|workspace)$")


class SmartActionRequest(BaseModel):
    conversation_id: uuid.UUID
    action: str = Field(..., pattern="^(summarize|insights|compare|questions|extract)$")
    prompt: str | None = Field(default=None, max_length=1000)


class AskResponse(BaseModel):
    conversation_id: uuid.UUID
    user_message: MessageResponse
    assistant_message: MessageResponse


class FeedbackRequest(BaseModel):
    message_id: uuid.UUID
    rating: str = Field(..., pattern="^(positive|negative)$")
    comment: str | None = Field(default=None, max_length=1000)


class FeedbackResponse(BaseModel):
    id: uuid.UUID
    message_id: uuid.UUID
    rating: str
    comment: str | None
    created_at: datetime

    model_config = {"from_attributes": True}
