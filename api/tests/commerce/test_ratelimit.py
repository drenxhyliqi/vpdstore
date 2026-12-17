"""Unit tests for `app.core.ratelimit` (no database)."""

import re

import pytest
from starlette.requests import Request

from app.core.ratelimit import SlidingWindowLimiter, client_ip, ip_hash


class Clock:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


def test_sliding_window_allows_limit_then_blocks_with_retry_after() -> None:
    clock = Clock()
    lim = SlidingWindowLimiter(5, 60, clock=clock)
    for i in range(5):
        clock.t = 1000 + i * 10  # 1000, 1010, ..., 1040
        assert lim.hit("ip").allowed
    clock.t = 1045
    blocked = lim.hit("ip")
    assert not blocked.allowed and blocked.retry_after == 15  # oldest (1000) expires at 1060
    assert lim.hit("other").allowed
    clock.t = 1060  # the first hit has left the window
    assert lim.hit("ip").allowed
    assert not lim.hit("ip").allowed


def test_blocked_attempts_do_not_extend_the_block() -> None:
    clock = Clock()
    lim = SlidingWindowLimiter(1, 60, clock=clock)
    assert lim.hit("ip").allowed
    for t in (1010, 1020, 1059):
        clock.t = t
        assert not lim.hit("ip").allowed
    clock.t = 1060
    assert lim.hit("ip").allowed


def test_memory_is_bounded() -> None:
    clock = Clock()
    lim = SlidingWindowLimiter(5, 60, max_keys=100, clock=clock)
    for i in range(1000):
        lim.hit(f"ip-{i}")
    assert len(lim) <= 100
    clock.t += 61  # all expired: dropped first, before any live key
    lim.hit("fresh")
    assert len(lim) == 1


def test_eviction_keeps_recent_keys() -> None:
    clock = Clock()
    lim = SlidingWindowLimiter(1, 60, max_keys=3, clock=clock)
    for key in ("a", "b", "c"):
        lim.hit(key)
    lim.hit("a")  # refreshes a
    lim.hit("d")  # evicts the least recently used: b
    assert not lim.hit("a").allowed  # still remembered
    assert lim.hit("b").allowed  # forgotten


def _request(peer: str, xff: str | None = None) -> Request:
    headers = [(b"x-forwarded-for", xff.encode())] if xff is not None else []
    return Request({"type": "http", "headers": headers, "client": (peer, 1234)})


@pytest.mark.parametrize(
    ("hops", "xff", "expected"),
    [
        (0, "1.1.1.1", "10.0.0.1"),  # no trusted proxy: header ignored
        (0, None, "10.0.0.1"),
        (1, "1.1.1.1", "1.1.1.1"),
        (1, "6.6.6.6, 1.1.1.1", "1.1.1.1"),  # spoofed left part ignored
        (2, "6.6.6.6, 1.1.1.1, 172.16.0.2", "1.1.1.1"),
        (2, "1.1.1.1", "10.0.0.1"),  # shorter than the proxy chain: peer
        (1, None, "10.0.0.1"),
        (1, "garbage", "10.0.0.1"),
        (1, "2001:db8::1", "2001:db8::1"),
    ],
)
def test_client_ip(hops: int, xff: str | None, expected: str) -> None:
    assert client_ip(_request("10.0.0.1", xff), trusted_proxy_hops=hops) == expected


def test_ip_hash_is_salted_hex_and_stable() -> None:
    h = ip_hash("1.1.1.1")
    assert re.fullmatch(r"[0-9a-f]{64}", h)
    assert h == ip_hash("1.1.1.1") != ip_hash("1.1.1.2")
    import hashlib

    assert h != hashlib.sha256(b"1.1.1.1").hexdigest()
