import time
from collections import defaultdict, deque
from threading import Lock
from fastapi import Request

from app.core.config import get_settings
from app.core.exceptions import RateLimitError


class SlidingWindowRateLimiter:
    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, limit: int, window_seconds: int = 60) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._buckets[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit:
                raise RateLimitError("Rate limit exceeded. Please wait a moment and try again.")
            q.append(now)


rate_limiter = SlidingWindowRateLimiter()


def enforce_rate_limit(request: Request, scope: str = "default", limit: int | None = None) -> None:
    settings = get_settings()
    effective_limit = limit or settings.rate_limit_per_minute
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"{scope}:{client_ip}", limit=effective_limit, window_seconds=60)
