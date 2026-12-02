import threading
import time
from typing import Protocol
import httpx

from app.core.config import get_settings
from app.core.exceptions import ServiceUnavailableError
from app.core.logging import logger


class EmbeddingProvider(Protocol):
    model_name: str
    dimension: int

    def embed_passages(self, texts: list[str]) -> tuple[list[list[float]], float]: ...

    def embed_query(self, text: str) -> tuple[list[float], float]: ...


class LocalSentenceTransformerProvider:
    """CPU-only multilingual embedding provider using intfloat/multilingual-e5-small."""

    def __init__(self, model_name: str, dimension: int = 384, batch_size: int = 16) -> None:
        self.model_name = model_name
        self.dimension = dimension
        self.batch_size = batch_size
        self._model = None
        self._lock = threading.Lock()

    def _get_model(self):
        if self._model is None:
            with self._lock:
                if self._model is None:
                    from sentence_transformers import SentenceTransformer

                    logger.info("Loading local embedding model '%s' on CPU...", self.model_name)
                    try:
                        self._model = SentenceTransformer(
                            self.model_name, device="cpu", local_files_only=True
                        )
                    except Exception:
                        self._model = SentenceTransformer(self.model_name, device="cpu")
        return self._model

    def _format_passage(self, text: str) -> str:
        if "e5" in self.model_name.lower() and not text.startswith("passage: "):
            return f"passage: {text}"
        return text

    def _format_query(self, text: str) -> str:
        if "e5" in self.model_name.lower() and not text.startswith("query: "):
            return f"query: {text}"
        return text

    def embed_passages(self, texts: list[str]) -> tuple[list[list[float]], float]:
        if not texts:
            return [], 0.0
        start = time.perf_counter()
        try:
            model = self._get_model()
            formatted = [self._format_passage(t) for t in texts]
            vectors = model.encode(
                formatted,
                batch_size=self.batch_size,
                normalize_embeddings=True,
                show_progress_bar=False,
            )
            result = [vec.tolist() for vec in vectors]
            if result and len(result[0]) != self.dimension:
                raise RuntimeError(
                    f"Embedding dimension mismatch: expected {self.dimension}, got {len(result[0])}"
                )
            elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
            return result, elapsed_ms
        except ServiceUnavailableError:
            raise
        except Exception as exc:
            raise ServiceUnavailableError(
                f"Embedding generation failed ({type(exc).__name__}).",
                code="EMBEDDING_UNAVAILABLE",
                stage="embedding",
            ) from exc

    def embed_query(self, text: str) -> tuple[list[float], float]:
        start = time.perf_counter()
        try:
            model = self._get_model()
            formatted = self._format_query(text)
            vec = model.encode(
                [formatted],
                batch_size=1,
                normalize_embeddings=True,
                show_progress_bar=False,
            )[0]
            result = vec.tolist()
            if len(result) != self.dimension:
                raise RuntimeError(
                    f"Query embedding dimension mismatch: expected {self.dimension}, got {len(result)}"
                )
            elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
            return result, elapsed_ms
        except ServiceUnavailableError:
            raise
        except Exception as exc:
            raise ServiceUnavailableError(
                f"Query embedding failed ({type(exc).__name__}).",
                code="EMBEDDING_UNAVAILABLE",
                stage="embedding",
            ) from exc


class HostedEmbeddingProvider:
    """OpenAI-compatible hosted embedding provider for production deployment."""

    def __init__(self, base_url: str, api_key: str, model_name: str, dimension: int = 384) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model_name = model_name
        self.dimension = dimension

    def embed_passages(self, texts: list[str]) -> tuple[list[list[float]], float]:
        return self._call_api(texts)

    def embed_query(self, text: str) -> tuple[list[float], float]:
        vecs, ms = self._call_api([text])
        return vecs[0], ms

    def _call_api(self, inputs: list[str]) -> tuple[list[list[float]], float]:
        if not self.base_url or not self.api_key:
            raise ServiceUnavailableError("Hosted embedding provider is not configured.")
        start = time.perf_counter()
        try:
            with httpx.Client(timeout=30.0) as client:
                resp = client.post(
                    f"{self.base_url}/embeddings",
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    json={"model": self.model_name, "input": inputs},
                )
                resp.raise_for_status()
                data = resp.json()
            vecs = [item["embedding"] for item in data["data"]]
            return vecs, round((time.perf_counter() - start) * 1000.0, 2)
        except Exception as exc:
            raise ServiceUnavailableError(f"Hosted embedding failed: {exc}") from exc


_embedding_provider: EmbeddingProvider | None = None


def get_embedding_provider() -> EmbeddingProvider:
    global _embedding_provider
    if _embedding_provider is None:
        settings = get_settings()
        if settings.embedding_provider == "hosted":
            _embedding_provider = HostedEmbeddingProvider(
                base_url=settings.hosted_llm_base_url,
                api_key=settings.hosted_llm_api_key,
                model_name=settings.embedding_model,
                dimension=settings.embedding_dimension,
            )
        else:
            _embedding_provider = LocalSentenceTransformerProvider(
                model_name=settings.embedding_model,
                dimension=settings.embedding_dimension,
                batch_size=settings.embedding_batch_size,
            )
    return _embedding_provider
