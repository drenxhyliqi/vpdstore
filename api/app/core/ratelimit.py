"""Client IP, IP hashing and a small in-process rate limiter (no dependency).

Client IP (`client_ip`): with `TRUSTED_PROXY_HOPS=0` (default) it is the socket peer and
`X-Forwarded-For` is ignored, so clients cannot spoof it. With N > 0 trusted proxies, each proxy
appends the address it received the request from, so the client is the N-th entry from the right.
A header shorter than N entries, or an entry that is not an IP, falls back to the socket peer.

`ip_hash` is an HMAC-SHA256 of the IP keyed with a value derived from `JWT_SECRET`, so the stored
hash cannot be reversed by hashing all 2^32 IPv4 addresses without the secret. The raw IP is never
stored. Rotating `JWT_SECRET` changes future hashes (old ones still group old orders).

`email_hash` is the same construction for a recipient email address (lower-cased and trimmed),
with its own key, so the per-recipient email cap (`app.services.email`) never holds a plain
address in memory.

`SlidingWindowLimiter` keeps, per key, the timestamps of the last `limit` hits (a sliding log), so
"5 per minute" is exact, not per calendar minute. Memory is bounded: at most `max_keys` keys, each
with at most `limit` timestamps; when full, expired keys are dropped first, then the least recently
used ones. It is **per process**: with several workers or instances each has its own counts, so the
effective limit is `limit × processes`. A multi-instance deployment needs a shared store (Redis or
a Postgres table) behind the same `hit()` interface.
"""

import hashlib
import hmac
import ipaddress
import math
import threading
import time
from collections import OrderedDict, deque
from collections.abc import Callable
from dataclasses import dataclass

from fastapi import Request

from app.core.config import get_settings


def client_ip(request: Request, trusted_proxy_hops: int | None = None) -> str:
    hops = get_settings().trusted_proxy_hops if trusted_proxy_hops is None else trusted_proxy_hops
    peer = request.client.host if request.client else "unknown"
    if hops <= 0:
        return peer
    header = request.headers.get("x-forwarded-for")
    if not header:
        return peer
    chain = [part.strip() for part in header.split(",")]
    if len(chain) < hops:
        return peer
    candidate = chain[-hops]
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return peer


def ip_hash(ip: str) -> str:
    """Salted SHA-256 (HMAC) hex of an IP address: 64 lower-case hex characters."""
    key = hashlib.sha256(b"vpd-ip-hash:" + get_settings().jwt_secret.encode()).digest()
    return hmac.new(key, ip.encode(), hashlib.sha256).hexdigest()


def email_hash(address: str) -> str:
    """HMAC-SHA256 hex of a lower-cased, trimmed email address. Only kept in memory (email cap)."""
    key = hashlib.sha256(b"vpd-email-hash:" + get_settings().jwt_secret.encode()).digest()
    return hmac.new(key, address.strip().lower().encode(), hashlib.sha256).hexdigest()


@dataclass(frozen=True)
class RateLimitResult:
    allowed: bool
    retry_after: int = 0  # whole seconds, >= 1 when not allowed


class SlidingWindowLimiter:
    def __init__(
        self,
        limit: int,
        window_seconds: float,
        *,
        max_keys: int = 10_000,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.limit = limit
        self.window = window_seconds
        self.max_keys = max_keys
        self._clock = clock
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = threading.Lock()

    def hit(self, key: str) -> RateLimitResult:
        """Counts one attempt for `key` unless it is already over the limit."""
        now = self._clock()
        with self._lock:
            hits = self._hits.get(key)
            if hits is None:
                self._make_room(now)
                hits = self._hits[key] = deque(maxlen=self.limit)
            else:
                self._hits.move_to_end(key)
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                retry = hits[0] + self.window - now
                return RateLimitResult(False, max(1, math.ceil(retry)))
            hits.append(now)
            return RateLimitResult(True)

    def _make_room(self, now: float) -> None:
        if len(self._hits) < self.max_keys:
            return
        expired = [k for k, h in self._hits.items() if not h or h[-1] <= now - self.window]
        for k in expired:
            del self._hits[k]
        while len(self._hits) >= self.max_keys:
            self._hits.popitem(last=False)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def __len__(self) -> int:
        return len(self._hits)


# POST /orders: 5 per minute per client IP (contract). Honeypot hits count too.
ORDER_RATE_LIMIT = 5
ORDER_RATE_WINDOW_SECONDS = 60
order_limiter = SlidingWindowLimiter(ORDER_RATE_LIMIT, ORDER_RATE_WINDOW_SECONDS)


def get_order_limiter() -> SlidingWindowLimiter:
    """FastAPI dependency, so tests can swap in a fresh limiter."""
    return order_limiter
