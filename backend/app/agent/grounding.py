import re
from dataclasses import dataclass, field
from typing import Any

from app.services.context_builder import EvidenceItem

_STOPWORDS = {
    "The", "This", "That", "These", "Those", "There", "Here", "It", "Its", "They", "Their",
    "However", "Additionally", "Furthermore", "Moreover", "Therefore", "Because", "Since",
    "While", "Although", "Though", "According", "Based", "Provided", "Source", "Sources",
    "Answer", "Question", "Note", "Summary", "Total", "Average", "Percentage", "Yes", "No",
    "Not", "None", "Only", "Both", "Each", "Some", "Many", "Several", "Various", "Other",
    "Another", "First", "Second", "Third", "Information", "Details", "Context", "Document",
    "Documents", "Mentioned", "Stated", "Specified", "Available", "Unavailable", "Missing",
    "Insufficient", "Partial", "Conflicting", "Derived", "Calculation", "Status",
}

_HINGLISH_MARKERS = {
    "kya", "hai", "hain", "kab", "kaise", "kitne", "kitna", "kitni", "kahan", "kaun",
    "isme", "mein", "me", "ka", "ki", "ke", "batao", "bataiye", "samjhao", "hote", "hua", "hui",
}


@dataclass
class GroundingAudit:
    is_grounded: bool
    unsupported_numbers: list[str] = field(default_factory=list)
    unsupported_entities: list[str] = field(default_factory=list)
    reasons: list[str] = field(default_factory=list)


def detect_user_language(question: str) -> str:
    """Detect user query language/script for response adaptation."""
    q_lower = question.lower()
    if "in hindi" in q_lower or "hindi mein" in q_lower or "hindi me" in q_lower:
        return "Hindi"
    if "in punjabi" in q_lower or "punjabi mein" in q_lower or "punjabi vich" in q_lower:
        return "Punjabi"
    if "in hinglish" in q_lower:
        return "Hinglish"
    if "in english" in q_lower:
        return "English"

    if any("\u0900" <= ch <= "\u097f" for ch in question):
        return "Hindi"
    if any("\u0a00" <= ch <= "\u0a7f" for ch in question):
        return "Punjabi"

    words = set(re.findall(r"[a-zA-Z]+", q_lower))
    if len(words & _HINGLISH_MARKERS) >= 2 or (
        len(words & _HINGLISH_MARKERS) == 1 and any(w in words for w in ("kya", "kitne", "kitna", "kab", "batao", "kaise"))
    ):
        return "Hinglish"

    return "English"


def _extract_numbers(text: str) -> set[str]:
    cleaned = re.sub(r"\[S\d+\]", " ", text, flags=re.IGNORECASE)
    raw = re.findall(r"\b\d[\d,]*(?:\.\d+)?\b", cleaned)
    normalized: set[str] = set()
    for n in raw:
        s = n.replace(",", "")
        try:
            f = float(s)
            normalized.add(str(int(f)) if f.is_integer() else str(round(f, 4)))
        except ValueError:
            normalized.add(s)
    return normalized


def _extract_entities_and_acronyms(text: str) -> list[str]:
    cleaned = re.sub(r"\[S\d+\]", " ", text, flags=re.IGNORECASE)
    candidates: list[str] = []

    # Acronyms / abbreviations like ODIs, T20, LBW, FIFA, API
    for m in re.findall(r"\b[A-Z][A-Za-z0-9]{1,8}s?\b", cleaned):
        if any(c.isupper() for c in m[1:]) or any(c.isdigit() for c in m):
            candidates.append(m)

    # Multi-word capitalized phrases (e.g., "Test Matches", "One Day Internationals")
    for m in re.findall(r"\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b", cleaned):
        candidates.append(m)

    # Single capitalized words not at sentence start
    for m in re.finditer(r"(?<=[a-z,;:\s]\s)([A-Z][a-z]{2,})\b", cleaned):
        word = m.group(1)
        if word not in _STOPWORDS:
            candidates.append(word)

    return list(dict.fromkeys(candidates))


def validate_answer_grounding(
    answer: str,
    question: str,
    evidence: list[EvidenceItem],
    tool_results: list[dict[str, Any]] | None = None,
) -> GroundingAudit:
    """
    Deterministic claim-level grounding audit:
    Checks that numbers and proper entities/acronyms in the answer are traceable
    to authorized evidence, the user question (for false-premise corrections), or tool results.
    """
    if not answer.strip():
        return GroundingAudit(is_grounded=False, reasons=["empty_answer"])

    source_blob = "\n".join(ev.content + " " + ev.document_title for ev in evidence)
    tool_blob = str(tool_results or "")
    allowed_blob = f"{source_blob}\n{question}\n{tool_blob}"
    allowed_lower = allowed_blob.lower()

    # 1. Numeric grounding check
    allowed_nums = _extract_numbers(allowed_blob)
    answer_nums = _extract_numbers(answer)
    # Also allow small list-item indices 1..9 if they appear as "1." or "2."
    list_indices = set(re.findall(r"(?m)^\s*(\d+)\.\s", answer))
    unsupported_nums = sorted(
        n for n in answer_nums if n not in allowed_nums and n not in list_indices
    )

    # 2. Entity & acronym grounding check
    entities = _extract_entities_and_acronyms(answer)
    unsupported_entities: list[str] = []
    for ent in entities:
        if ent in _STOPWORDS:
            continue
        ent_l = ent.lower()
        # Check exact substring or singular form
        if ent_l in allowed_lower:
            continue
        if ent_l.endswith("s") and ent_l[:-1] in allowed_lower:
            continue
        # For multi-word capitalized phrases, check if all non-stopword parts exist in allowed_blob
        parts = [p for p in ent.split() if p not in _STOPWORDS]
        if parts and all(p.lower() in allowed_lower for p in parts):
            continue
        unsupported_entities.append(ent)

    reasons: list[str] = []
    if unsupported_nums:
        reasons.append(f"unsupported_numbers:{','.join(unsupported_nums)}")
    if unsupported_entities:
        reasons.append(f"unsupported_entities:{','.join(unsupported_entities)}")

    return GroundingAudit(
        is_grounded=(len(reasons) == 0),
        unsupported_numbers=unsupported_nums,
        unsupported_entities=unsupported_entities,
        reasons=reasons,
    )
