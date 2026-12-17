import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app

client = TestClient(app)
ALLOWED_ORIGIN = get_settings().cors_origins[0]


def test_health_returns_ok() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_cors_allows_web_origin() -> None:
    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN


def test_cors_rejects_unknown_origin() -> None:
    response = client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in response.headers


def _preflight(method: str, headers: str | None = None, origin: str = ALLOWED_ORIGIN):
    h = {"Origin": origin, "Access-Control-Request-Method": method}
    if headers is not None:
        h["Access-Control-Request-Headers"] = headers
    return client.options("/api/v1/products", headers=h)


def test_cors_post_preflight_with_idempotency_key_is_allowed() -> None:
    r = _preflight("POST", "content-type, idempotency-key")
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert r.headers["access-control-allow-credentials"] == "true"
    allowed = {h.strip().lower() for h in r.headers["access-control-allow-headers"].split(",")}
    assert {"content-type", "idempotency-key", "x-requested-with"} <= allowed
    methods = {m.strip() for m in r.headers["access-control-allow-methods"].split(",")}
    assert methods == {"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}


@pytest.mark.parametrize("method", ["GET", "PUT", "PATCH", "DELETE"])
def test_cors_preflight_allowed_methods(method: str) -> None:
    assert _preflight(method, "x-requested-with").status_code == 200


@pytest.mark.parametrize("headers", ["x-random-header", "content-type, authorization", "cookie"])
def test_cors_preflight_rejects_other_headers(headers: str) -> None:
    r = _preflight("POST", headers)
    assert r.status_code == 400


@pytest.mark.parametrize("method", ["TRACE", "CONNECT", "PROPFIND"])
def test_cors_preflight_rejects_other_methods(method: str) -> None:
    assert _preflight(method).status_code == 400


def test_cors_post_preflight_from_unknown_origin_is_rejected() -> None:
    r = _preflight("POST", "content-type, idempotency-key", origin="https://evil.example")
    assert r.status_code == 400
    assert "access-control-allow-origin" not in r.headers


def test_cors_exposes_retry_after_to_the_browser() -> None:
    # Checkout reads Retry-After on 429; a cross-origin page sees it only if it is exposed.
    r = client.get("/api/v1/health", headers={"Origin": ALLOWED_ORIGIN})
    exposed = {h.strip().lower() for h in r.headers["access-control-expose-headers"].split(",")}
    assert exposed == {"retry-after"}
