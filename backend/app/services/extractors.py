import hashlib
import io
import ipaddress
import re
import socket
import time
import urllib.parse
import zipfile
from dataclasses import dataclass
import fitz  # PyMuPDF
import httpx
from bs4 import BeautifulSoup
from docx import Document as DocxDocument

from app.core.exceptions import AppError

MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024  # 50 MB zip-bomb guard


@dataclass
class ExtractedSection:
    text: str
    page_number: int | None = None
    section_title: str | None = None


@dataclass
class ExtractionResult:
    title: str
    full_text: str
    sections: list[ExtractedSection]
    metadata: dict
    extraction_ms: float


def sanitize_filename(filename: str) -> str:
    base = filename.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", base).strip("._")
    return cleaned[:180] or "document"


def compute_content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def normalize_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_from_plain_text(text: str, title: str, metadata: dict | None = None) -> ExtractionResult:
    start = time.perf_counter()
    cleaned = normalize_text(text)
    if not cleaned:
        raise AppError("Provided text is empty.", status_code=422, code="empty_content")
    elapsed = round((time.perf_counter() - start) * 1000.0, 2)
    return ExtractionResult(
        title=title.strip()[:255],
        full_text=cleaned,
        sections=[ExtractedSection(text=cleaned, page_number=None, section_title=None)],
        metadata=metadata or {},
        extraction_ms=elapsed,
    )


def extract_from_txt_bytes(raw_bytes: bytes, filename: str) -> ExtractionResult:
    if b"\x00" in raw_bytes[:4096]:
        raise AppError("Invalid TXT file: binary content detected.", status_code=422, code="invalid_txt")
    try:
        decoded = raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        decoded = raw_bytes.decode("latin-1", errors="replace")
    return extract_from_plain_text(decoded, title=sanitize_filename(filename))


def extract_from_pdf_bytes(raw_bytes: bytes, filename: str) -> ExtractionResult:
    start = time.perf_counter()
    if not raw_bytes.startswith(b"%PDF-"):
        raise AppError("Invalid PDF file signature.", status_code=422, code="invalid_pdf")
    try:
        doc = fitz.open(stream=raw_bytes, filetype="pdf")
    except Exception as exc:
        raise AppError(f"Unable to open PDF document: {exc}", status_code=422, code="malformed_pdf") from exc

    sections: list[ExtractedSection] = []
    page_texts: list[str] = []
    page_count = len(doc)
    try:
        for idx, page in enumerate(doc, start=1):
            raw_page = page.get_text("text") or ""
            cleaned_page = normalize_text(raw_page)
            if cleaned_page:
                sections.append(ExtractedSection(text=cleaned_page, page_number=idx))
                page_texts.append(cleaned_page)
    finally:
        doc.close()

    full_text = "\n\n".join(page_texts).strip()
    if page_count > 0 and len(full_text) < 15:
        raise AppError(
            "This PDF appears to be scanned or image-only with no extractable text. "
            "OCR is not enabled in this release.",
            status_code=422,
            code="scanned_pdf_unsupported",
        )
    if not full_text:
        raise AppError("No readable text found in PDF.", status_code=422, code="empty_pdf")

    elapsed = round((time.perf_counter() - start) * 1000.0, 2)
    return ExtractionResult(
        title=sanitize_filename(filename),
        full_text=full_text,
        sections=sections,
        metadata={"page_count": page_count},
        extraction_ms=elapsed,
    )


def extract_from_docx_bytes(raw_bytes: bytes, filename: str) -> ExtractionResult:
    start = time.perf_counter()
    if not raw_bytes.startswith(b"PK\x03\x04"):
        raise AppError("Invalid DOCX file signature.", status_code=422, code="invalid_docx")

    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            total_uncompressed = sum(info.file_size for info in zf.infolist())
            if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
                raise AppError(
                    "DOCX archive exceeds safe expansion limit.",
                    status_code=422,
                    code="docx_expansion_limit",
                )
    except zipfile.BadZipFile as exc:
        raise AppError("Malformed DOCX archive.", status_code=422, code="malformed_docx") from exc

    try:
        doc = DocxDocument(io.BytesIO(raw_bytes))
    except Exception as exc:
        raise AppError(f"Unable to parse DOCX document: {exc}", status_code=422, code="malformed_docx") from exc

    sections: list[ExtractedSection] = []
    current_heading: str | None = None
    buffer: list[str] = []

    for para in doc.paragraphs:
        txt = normalize_text(para.text)
        if not txt:
            continue
        style_name = (para.style.name or "").lower() if para.style else ""
        if "heading" in style_name:
            if buffer:
                sections.append(
                    ExtractedSection(text="\n".join(buffer), section_title=current_heading)
                )
                buffer = []
            current_heading = txt[:255]
        buffer.append(txt)

    for table in doc.tables:
        table_lines = []
        for row in table.rows:
            cells = [normalize_text(cell.text) for cell in row.cells]
            if any(cells):
                table_lines.append(" | ".join(cells))
        if table_lines:
            buffer.append("\n".join(table_lines))

    if buffer:
        sections.append(ExtractedSection(text="\n".join(buffer), section_title=current_heading))

    full_text = "\n\n".join(s.text for s in sections).strip()
    if not full_text:
        raise AppError("No readable text found in DOCX.", status_code=422, code="empty_docx")

    elapsed = round((time.perf_counter() - start) * 1000.0, 2)
    return ExtractionResult(
        title=sanitize_filename(filename),
        full_text=full_text,
        sections=sections,
        metadata={"section_count": len(sections)},
        extraction_ms=elapsed,
    )


def _validate_public_url(url: str) -> urllib.parse.ParseResult:
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc or not parsed.hostname:
        raise AppError("Only valid HTTP and HTTPS URLs are allowed.", status_code=422, code="invalid_url")

    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "0.0.0.0", "::1", "metadata.google.internal"):
        raise AppError("Access to local or metadata hosts is forbidden.", status_code=422, code="ssrf_blocked")

    try:
        addr_infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise AppError(f"Could not resolve URL hostname: {host}", status_code=422, code="dns_failed") from exc

    for info in addr_infos:
        ip_str = info[4][0].split("%")[0]
        ip_obj = ipaddress.ip_address(ip_str)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        ):
            raise AppError(
                "URL resolves to a restricted/private network address.",
                status_code=422,
                code="ssrf_blocked",
            )
    return parsed


def fetch_and_extract_url(url: str, custom_title: str | None = None, max_bytes: int = 2_000_000) -> ExtractionResult:
    start = time.perf_counter()
    current_url = url.strip()
    max_redirects = 3

    with httpx.Client(timeout=10.0, follow_redirects=False) as client:
        resp: httpx.Response | None = None
        for _ in range(max_redirects + 1):
            _validate_public_url(current_url)
            try:
                resp = client.get(
                    current_url,
                    headers={"User-Agent": "ContextAI-Fetcher/1.0 (+https://contextai.local)"},
                )
            except httpx.HTTPError as exc:
                raise AppError(f"Failed to fetch URL: {exc}", status_code=422, code="url_fetch_failed") from exc

            if resp.status_code in (301, 302, 303, 307, 308):
                loc = resp.headers.get("location")
                if not loc:
                    break
                current_url = urllib.parse.urljoin(current_url, loc)
                continue
            break

        if resp is None:
            raise AppError("No response from URL.", status_code=422, code="url_fetch_failed")
        if resp.status_code in (301, 302, 303, 307, 308):
            raise AppError("Too many redirects while fetching URL.", status_code=422, code="too_many_redirects")
        if resp.status_code >= 400:
            raise AppError(
                f"Target URL returned HTTP {resp.status_code}.",
                status_code=422,
                code="url_http_error",
            )

        content_type = (resp.headers.get("content-type") or "").lower()
        if not any(ct in content_type for ct in ("text/html", "text/plain", "application/xhtml+xml")):
            raise AppError(
                f"Unsupported URL content type: {content_type or 'unknown'}",
                status_code=422,
                code="unsupported_content_type",
            )

        raw = resp.content
        if len(raw) > max_bytes:
            raise AppError("URL response exceeds maximum allowed size.", status_code=422, code="url_too_large")

    if "text/plain" in content_type:
        text = raw.decode("utf-8", errors="replace")
        title = custom_title or urllib.parse.urlparse(current_url).hostname or "Web Text"
        res = extract_from_plain_text(text, title=title, metadata={"retrieved_url": current_url})
        res.extraction_ms = round((time.perf_counter() - start) * 1000.0, 2)
        return res

    soup = BeautifulSoup(raw, "lxml")
    page_title = custom_title or (soup.title.string.strip() if soup.title and soup.title.string else current_url)
    for tag in soup(["script", "style", "noscript", "iframe", "svg", "nav", "footer", "aside"]):
        tag.decompose()

    main_node = soup.find(id="mw-content-text") or soup.find("article") or soup.find("main") or soup.body or soup
    blocks: list[str] = []
    for elem in main_node.find_all(["h1", "h2", "h3", "p", "li"]):
        txt = normalize_text(elem.get_text(" ", strip=True))
        if txt and len(txt) > 1:
            blocks.append(txt)

    full_text = normalize_text("\n\n".join(blocks))
    if not full_text:
        full_text = normalize_text(main_node.get_text("\n", strip=True))
    if not full_text:
        raise AppError("Could not extract readable text from webpage.", status_code=422, code="empty_webpage")

    elapsed = round((time.perf_counter() - start) * 1000.0, 2)
    return ExtractionResult(
        title=page_title[:255],
        full_text=full_text,
        sections=[ExtractedSection(text=full_text, section_title=page_title[:255])],
        metadata={"retrieved_url": current_url},
        extraction_ms=elapsed,
    )
