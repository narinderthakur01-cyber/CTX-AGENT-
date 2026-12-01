import uuid
from typing import Any, TypedDict


class AgentState(TypedDict, total=False):
    question: str
    normalized_question: str
    action_mode: str  # auto, summarize, insights, compare, questions, extract
    intent: str
    workspace_id: uuid.UUID
    document_ids: list[uuid.UUID] | None
    conversation_history: list[dict[str, str]]

    routing_mode: str  # direct, retrieval, empty
    context_text: str
    evidence: list[Any]

    tool_results: list[dict[str, Any]]
    calculations: list[dict[str, Any]]

    answer: str
    status: str  # ANSWERED, PARTIALLY_ANSWERED, INSUFFICIENT_EVIDENCE, OUT_OF_CONTEXT, NEEDS_CLARIFICATION, CONFLICTING_EVIDENCE, ERROR
    cited_labels: list[str]
    suggested_followups: list[str]

    retry_count: int
    max_retries: int
    metrics: dict[str, float]
    error: str | None
