import asyncio
import time
from dataclasses import dataclass
from typing import Protocol
import httpx

from app.core.config import get_settings
from app.core.exceptions import ServiceUnavailableError


@dataclass
class LLMResponse:
    content: str
    model: str
    latency_ms: float
    prompt_tokens: int = 0
    completion_tokens: int = 0


class LLMProvider(Protocol):
    async def generate(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.1,
        max_tokens: int | None = None,
        json_mode: bool = False,
    ) -> LLMResponse: ...

    async def health_check(self) -> dict[str, object]: ...


class OllamaLLMProvider:
    """CPU-safe Ollama provider with bounded concurrency and think=False for Qwen3."""

    def __init__(
        self,
        base_url: str,
        model: str,
        timeout_seconds: float = 60.0,
        max_concurrency: int = 1,
        num_ctx: int = 4096,
        num_predict: int = 768,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.num_ctx = num_ctx
        self.num_predict = num_predict
        self._semaphore = asyncio.Semaphore(max(1, max_concurrency))

    async def generate(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.1,
        max_tokens: int | None = None,
        json_mode: bool = False,
    ) -> LLMResponse:
        payload: dict[str, object] = {
            "model": self.model,
            "messages": messages,
            "stream": False,
            "think": False,
            "keep_alive": "15m",
            "options": {
                "temperature": temperature,
                "num_ctx": self.num_ctx,
                "num_predict": max_tokens or self.num_predict,
            },
        }
        if json_mode:
            payload["format"] = "json"

        start = time.perf_counter()
        async with self._semaphore:
            try:
                async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                    resp = await client.post(f"{self.base_url}/api/chat", json=payload)
                    resp.raise_for_status()
                    data = resp.json()
            except httpx.TimeoutException as exc:
                raise ServiceUnavailableError(
                    "AI model inference timed out. Please try again.",
                    code="AI_SERVICE_TIMEOUT",
                    stage="llm_inference",
                ) from exc
            except httpx.HTTPError as exc:
                raise ServiceUnavailableError(
                    f"AI model service unavailable ({type(exc).__name__}).",
                    code="AI_SERVICE_UNAVAILABLE",
                    stage="llm_inference",
                ) from exc

        latency_ms = (time.perf_counter() - start) * 1000.0
        msg = data.get("message") or {}
        return LLMResponse(
            content=(msg.get("content") or "").strip(),
            model=data.get("model", self.model),
            latency_ms=round(latency_ms, 2),
            prompt_tokens=int(data.get("prompt_eval_count") or 0),
            completion_tokens=int(data.get("eval_count") or 0),
        )

    async def health_check(self) -> dict[str, object]:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                resp.raise_for_status()
                models = [m.get("name") for m in resp.json().get("models", [])]
            return {
                "provider": "ollama",
                "status": "ok" if self.model in models else "degraded",
                "model": self.model,
                "model_available": self.model in models,
            }
        except Exception as exc:
            return {
                "provider": "ollama",
                "status": "unavailable",
                "model": self.model,
                "error": str(exc),
            }


class HostedOpenAICompatProvider:
    """OpenAI-compatible hosted inference provider for production deployment."""

    def __init__(self, base_url: str, api_key: str, model: str, timeout_seconds: float = 60.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.timeout_seconds = timeout_seconds

    async def generate(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.1,
        max_tokens: int | None = None,
        json_mode: bool = False,
    ) -> LLMResponse:
        if not self.base_url or not self.api_key or not self.model:
            raise ServiceUnavailableError("Hosted LLM provider is not configured.")
        payload: dict[str, object] = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens or 768,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        start = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                resp = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {self.api_key}"},
                    json=payload,
                )
                resp.raise_for_status()
                data = resp.json()
        except httpx.HTTPError as exc:
            raise ServiceUnavailableError(f"Hosted LLM request failed: {exc}") from exc

        latency_ms = (time.perf_counter() - start) * 1000.0
        choice = (data.get("choices") or [{}])[0]
        usage = data.get("usage") or {}
        return LLMResponse(
            content=((choice.get("message") or {}).get("content") or "").strip(),
            model=data.get("model", self.model),
            latency_ms=round(latency_ms, 2),
            prompt_tokens=int(usage.get("prompt_tokens") or 0),
            completion_tokens=int(usage.get("completion_tokens") or 0),
        )

    async def health_check(self) -> dict[str, object]:
        configured = bool(self.base_url and self.api_key and self.model)
        return {
            "provider": "hosted",
            "status": "ok" if configured else "unconfigured",
            "model": self.model or None,
        }


_provider_instance: LLMProvider | None = None


def get_llm_provider() -> LLMProvider:
    global _provider_instance
    if _provider_instance is None:
        settings = get_settings()
        if settings.llm_provider == "hosted":
            _provider_instance = HostedOpenAICompatProvider(
                base_url=settings.hosted_llm_base_url,
                api_key=settings.hosted_llm_api_key,
                model=settings.hosted_llm_model,
                timeout_seconds=settings.ollama_timeout_seconds,
            )
        else:
            _provider_instance = OllamaLLMProvider(
                base_url=settings.ollama_host,
                model=settings.ollama_model,
                timeout_seconds=settings.ollama_timeout_seconds,
                max_concurrency=settings.ollama_max_concurrency,
                num_ctx=settings.ollama_num_ctx,
                num_predict=settings.ollama_num_predict,
            )
    return _provider_instance
