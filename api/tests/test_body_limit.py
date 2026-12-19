"""The 64 KiB request body cap (app.core.body_limit, contract v1.10): 413 `bad_request` with an
Albanian detail, decided by `Content-Length` up front or by counting streamed bytes, with CORS."""

import json
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from starlette.types import Message, Receive, Scope, Send

from app.core.body_limit import MAX_BODY_BYTES, BodySizeLimitMiddleware
from app.core.config import Settings
from app.main import create_app

ORIGIN = "http://localhost:3000"
TOO_LARGE = {"detail": "Kërkesa është shumë e madhe.", "code": "bad_request"}


@pytest.fixture
def stack(client: TestClient) -> TestClient:
    """`create_app()` (the real middleware stack) on the test session, with a known origin."""
    from app.core.db import get_db
    from app.main import app as main_app

    test_app = create_app(Settings(_env_file=None, web_origin=ORIGIN))  # type: ignore[call-arg]
    test_app.dependency_overrides.update(main_app.dependency_overrides)  # get_db, limiter
    assert get_db in test_app.dependency_overrides
    return TestClient(test_app, raise_server_exceptions=False)


def _assert_413_with_cors(r) -> None:
    assert r.status_code == 413, (r.status_code, r.text[:200])
    assert r.json() == TOO_LARGE
    assert r.headers["access-control-allow-origin"] == ORIGIN
    assert r.headers["access-control-allow-credentials"] == "true"
    assert len(r.content) < 200  # nothing echoed


def _padded(size: int) -> bytes:
    return json.dumps({"items": [], "pad": "a" * size}).encode()


def test_content_length_over_cap_is_413_with_cors(stack: TestClient) -> None:
    r = stack.post(
        "/api/v1/cart/quote",
        content=_padded(MAX_BODY_BYTES),
        headers={"Content-Type": "application/json", "Origin": ORIGIN},
    )
    _assert_413_with_cors(r)


def test_chunked_body_over_cap_is_413_with_cors(stack: TestClient) -> None:
    payload = _padded(3 * MAX_BODY_BYTES)

    def chunks() -> Iterator[bytes]:
        for i in range(0, len(payload), 4096):
            yield payload[i : i + 4096]

    r = stack.post(
        "/api/v1/cart/quote",
        content=chunks(),  # no Content-Length: Transfer-Encoding: chunked
        headers={"Content-Type": "application/json", "Origin": ORIGIN},
    )
    _assert_413_with_cors(r)


def test_body_at_cap_is_not_refused(stack: TestClient) -> None:
    body = json.dumps({"items": [], "pad": ""}).encode()
    body = body.replace(b'""', b'"' + b"a" * (MAX_BODY_BYTES - len(body)) + b'"')
    assert len(body) == MAX_BODY_BYTES
    r = stack.post("/api/v1/cart/quote", content=body, headers={"Content-Type": "application/json"})
    assert r.status_code == 422  # validation runs (unknown `pad`), the size is fine


def test_normal_quote_still_works(stack: TestClient) -> None:
    r = stack.post("/api/v1/cart/quote", json={"items": []}, headers={"Origin": ORIGIN})
    assert r.status_code == 200


# --- The middleware alone, at ASGI level: many small chunks, no Content-Length -----------------


async def _run(app, chunks: list[bytes], headers: list[tuple[bytes, bytes]]) -> list[Message]:
    sent: list[Message] = []
    queue = [{"type": "http.request", "body": c, "more_body": i < len(chunks) - 1} for i, c in enumerate(chunks)]

    async def receive() -> Message:
        return queue.pop(0) if queue else {"type": "http.disconnect"}

    async def send(message: Message) -> None:
        sent.append(message)

    scope = {"type": "http", "method": "POST", "path": "/", "headers": headers}
    await app(scope, receive, send)
    return sent


async def _reading_app(scope: Scope, receive: Receive, send: Send) -> None:
    """Reads the whole body, then answers 200 with its length (no HTTPException handler)."""
    total, more = 0, True
    while more:
        message = await receive()
        total += len(message.get("body", b""))
        more = message.get("more_body", False)
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": str(total).encode()})


@pytest.mark.anyio
async def test_streamed_bytes_are_counted_across_chunks() -> None:
    mw = BodySizeLimitMiddleware(_reading_app, max_bytes=100)
    sent = await _run(mw, [b"x" * 30] * 4, [])  # 120 bytes in 4 chunks
    assert sent[0]["status"] == 413
    assert json.loads(sent[1]["body"]) == TOO_LARGE


@pytest.mark.anyio
async def test_streamed_body_under_cap_passes() -> None:
    mw = BodySizeLimitMiddleware(_reading_app, max_bytes=100)
    sent = await _run(mw, [b"x" * 25] * 4, [])
    assert sent[0]["status"] == 200 and sent[1]["body"] == b"100"


@pytest.mark.anyio
async def test_declared_length_is_refused_before_reading() -> None:
    async def must_not_run(scope: Scope, receive: Receive, send: Send) -> None:
        raise AssertionError("the app ran")

    mw = BodySizeLimitMiddleware(must_not_run, max_bytes=100)
    sent = await _run(mw, [b""], [(b"content-length", b"101")])
    assert sent[0]["status"] == 413


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"
