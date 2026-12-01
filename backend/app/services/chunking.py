from dataclasses import dataclass
from app.services.extractors import ExtractedSection


@dataclass
class ChunkPiece:
    chunk_index: int
    content: str
    page_number: int | None
    section_title: str | None
    paragraph_index: int
    start_offset: int
    end_offset: int
    token_estimate: int


def estimate_tokens(text: str) -> int:
    # ~4 chars per token heuristic for multilingual text
    return max(1, (len(text) + 3) // 4)


def chunk_sections(
    sections: list[ExtractedSection],
    chunk_size_chars: int = 1200,
    overlap_chars: int = 180,
) -> list[ChunkPiece]:
    """Split extracted sections into overlapping chunks preserving page/section/offset metadata."""
    chunks: list[ChunkPiece] = []
    chunk_idx = 0
    global_offset = 0

    for sec in sections:
        paragraphs = [p.strip() for p in sec.text.split("\n\n") if p.strip()]
        if not paragraphs:
            paragraphs = [sec.text.strip()] if sec.text.strip() else []

        current_parts: list[str] = []
        current_len = 0
        start_para_idx = 0
        chunk_start_offset = global_offset

        for p_idx, para in enumerate(paragraphs):
            # If a single paragraph exceeds chunk_size_chars, slice it with overlap
            if len(para) > chunk_size_chars:
                if current_parts:
                    joined = "\n\n".join(current_parts)
                    chunks.append(
                        ChunkPiece(
                            chunk_index=chunk_idx,
                            content=joined,
                            page_number=sec.page_number,
                            section_title=sec.section_title,
                            paragraph_index=start_para_idx,
                            start_offset=chunk_start_offset,
                            end_offset=chunk_start_offset + len(joined),
                            token_estimate=estimate_tokens(joined),
                        )
                    )
                    chunk_idx += 1
                    current_parts = []
                    current_len = 0

                pos = 0
                step = max(1, chunk_size_chars - overlap_chars)
                while pos < len(para):
                    piece = para[pos : pos + chunk_size_chars].strip()
                    if piece:
                        chunks.append(
                            ChunkPiece(
                                chunk_index=chunk_idx,
                                content=piece,
                                page_number=sec.page_number,
                                section_title=sec.section_title,
                                paragraph_index=p_idx,
                                start_offset=global_offset + pos,
                                end_offset=global_offset + pos + len(piece),
                                token_estimate=estimate_tokens(piece),
                            )
                        )
                        chunk_idx += 1
                    if pos + chunk_size_chars >= len(para):
                        break
                    pos += step
                global_offset += len(para) + 2
                chunk_start_offset = global_offset
                start_para_idx = p_idx + 1
                continue

            added_len = len(para) + (2 if current_parts else 0)
            if current_parts and current_len + added_len > chunk_size_chars:
                joined = "\n\n".join(current_parts)
                chunks.append(
                    ChunkPiece(
                        chunk_index=chunk_idx,
                        content=joined,
                        page_number=sec.page_number,
                        section_title=sec.section_title,
                        paragraph_index=start_para_idx,
                        start_offset=chunk_start_offset,
                        end_offset=chunk_start_offset + len(joined),
                        token_estimate=estimate_tokens(joined),
                    )
                )
                chunk_idx += 1

                # Keep trailing overlap
                tail = joined[-overlap_chars:].strip() if overlap_chars > 0 else ""
                current_parts = [tail] if tail else []
                current_len = len(tail)
                chunk_start_offset = max(0, global_offset - len(tail))
                start_para_idx = p_idx

            if not current_parts:
                start_para_idx = p_idx
                chunk_start_offset = global_offset
            current_parts.append(para)
            current_len += added_len
            global_offset += len(para) + 2

        if current_parts:
            joined = "\n\n".join(current_parts)
            chunks.append(
                ChunkPiece(
                    chunk_index=chunk_idx,
                    content=joined,
                    page_number=sec.page_number,
                    section_title=sec.section_title,
                    paragraph_index=start_para_idx,
                    start_offset=chunk_start_offset,
                    end_offset=chunk_start_offset + len(joined),
                    token_estimate=estimate_tokens(joined),
                )
            )
            chunk_idx += 1

    return chunks
