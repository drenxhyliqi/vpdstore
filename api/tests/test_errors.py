"""The shared error body (app.core.errors). Throwaway routes live on separate test apps only:
`error_client` (bare app, handlers only) and `real_stack` (`create_app()`, real middleware stack)."""

import logging

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.errors import ApiError, not_found, register_error_handlers


@pytest.fixture
def error_client() -> TestClient:
    test_app = FastAPI()
    register_error_handlers(test_app)

    @test_app.get("/plain")
    def plain() -> None:
        raise not_found("Produkti nuk u gjet.")

    @test_app.get("/with-extra")
    def with_extra() -> None:
        raise ApiError(409, "out_of_stock", "Disa produkte nuk janë në stok.", extra={"product_ids": [3, 7]})

    @test_app.get("/limited")
    def limited() -> None:
        raise ApiError(429, "rate_limited", "Shumë kërkesa.", retry_after=30)

    @test_app.get("/boom")
    def boom() -> None:
        raise RuntimeError("secret connection string postgres://user:pw@db")

    @test_app.get("/typed")
    def typed(n: int) -> int:
        return n

    # raise_server_exceptions=False: Starlette re-raises after the 500 handler ran; we want the response.
    return TestClient(test_app, raise_server_exceptions=False)


def test_body_without_extra(error_client: TestClient) -> None:
    r = error_client.get("/plain")
    assert r.status_code == 404
    assert r.json() == {"detail": "Produkti nuk u gjet.", "code": "not_found"}
    assert "retry-after" not in r.headers


def test_body_with_extra(error_client: TestClient) -> None:
    r = error_client.get("/with-extra")
    assert r.status_code == 409
    assert r.json() == {
        "detail": "Disa produkte nuk janë në stok.", "code": "out_of_stock", "extra": {"product_ids": [3, 7]},
    }  # fmt: skip


def test_retry_after_header(error_client: TestClient) -> None:
    r = error_client.get("/limited")
    assert r.status_code == 429
    assert r.headers["retry-after"] == "30"
    assert r.json() == {"detail": "Shumë kërkesa.", "code": "rate_limited"}


def test_unhandled_error_is_hidden_and_logged(error_client: TestClient, caplog) -> None:
    with caplog.at_level(logging.ERROR, logger="app.errors"):
        r = error_client.get("/boom")
    assert r.status_code == 500
    assert r.json() == {"detail": "Ndodhi një gabim. Provoni përsëri.", "code": "internal_error"}
    assert "secret" not in r.text
    record = next(rec for rec in caplog.records if rec.name == "app.errors")
    assert record.exc_info is not None and "secret connection string" in str(record.exc_info[1])


def test_validation_keeps_fastapi_shape_without_input(error_client: TestClient) -> None:
    r = error_client.get("/typed", params={"n": "x"})
    assert r.status_code == 422
    body = r.json()
    assert set(body) == {"detail"} and isinstance(body["detail"], list)
    assert body["detail"][0]["loc"] == ["query", "n"]
    assert set(body["detail"][0]) == {"type", "loc", "msg"}  # never `input`/`ctx` (contract v1.10)


def test_real_app_validation_keeps_shape(client: TestClient) -> None:
    r = client.get("/api/v1/products", params={"page": 0})
    assert r.status_code == 422
    assert set(r.json()) == {"detail"} and isinstance(r.json()["detail"], list)
    assert all(set(item) == {"type", "loc", "msg"} for item in r.json()["detail"])


@pytest.mark.parametrize(
    ("path", "params", "detail"),
    [
        ("/api/v1/products/nope", {}, "Produkti nuk u gjet."),
        ("/api/v1/products", {"category": "nope"}, "Kategoria nuk u gjet."),
    ],
)
def test_catalogue_404_body_unchanged_and_not_cached(
    client: TestClient, path: str, params: dict, detail: str
) -> None:
    r = client.get(path, params=params)
    assert r.status_code == 404
    assert r.json() == {"detail": detail, "code": "not_found"}
    assert "public" not in r.headers.get("cache-control", "")


# --- The real middleware stack (create_app): CORS must wrap every error, 500s included ------------

ALLOWED_ORIGIN = "http://localhost:3000"


@pytest.fixture
def real_stack(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """`create_app()` with a known origin, plus throwaway routes added to that instance only."""
    from app.core.config import Settings
    from app.main import create_app

    test_app = create_app(Settings(_env_file=None, web_origin=ALLOWED_ORIGIN))  # type: ignore[call-arg]

    @test_app.get("/api/v1/__boom")
    def boom() -> None:
        raise RuntimeError("secret connection string postgres://user:pw@db")

    @test_app.post("/api/v1/__boom")
    def boom_post() -> None:
        raise RuntimeError("boom on POST")

    @test_app.get("/api/v1/__status/{status}")
    def status(status: int) -> None:
        from fastapi import HTTPException

        raise HTTPException(status_code=status, detail="English internals")

    return TestClient(test_app, raise_server_exceptions=False)


@pytest.mark.parametrize("method", ["get", "post"])
def test_500_through_real_stack_is_readable_by_allowed_origin(
    real_stack: TestClient, caplog, method: str
) -> None:
    with caplog.at_level(logging.ERROR):
        r = getattr(real_stack, method)("/api/v1/__boom", headers={"Origin": ALLOWED_ORIGIN})
    assert r.status_code == 500
    assert r.json() == {"detail": "Ndodhi një gabim. Provoni përsëri.", "code": "internal_error"}
    assert r.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert r.headers["access-control-allow-credentials"] == "true"
    assert "secret" not in r.text
    # Logged exactly once, with the traceback.
    errors = [rec for rec in caplog.records if rec.levelno >= logging.ERROR]
    assert len(errors) == 1 and errors[0].name == "app.errors" and errors[0].exc_info is not None


def test_500_through_real_stack_is_not_readable_by_other_origins(real_stack: TestClient) -> None:
    r = real_stack.get("/api/v1/__boom", headers={"Origin": "https://evil.example"})
    assert r.status_code == 500 and r.json()["code"] == "internal_error"
    assert "access-control-allow-origin" not in r.headers


def test_unknown_route_is_contract_404_with_cors(real_stack: TestClient) -> None:
    r = real_stack.get("/api/v1/does-not-exist", headers={"Origin": ALLOWED_ORIGIN})
    assert r.status_code == 404
    assert r.json() == {"detail": "Nuk u gjet.", "code": "not_found"}
    assert r.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert "public" not in r.headers.get("cache-control", "")


def test_wrong_method_is_contract_405_with_allow_header(real_stack: TestClient) -> None:
    r = real_stack.delete("/api/v1/products", headers={"Origin": ALLOWED_ORIGIN})
    assert r.status_code == 405
    assert r.json() == {"detail": "Kjo metodë nuk lejohet.", "code": "method_not_allowed"}
    assert r.headers["allow"] == "GET"
    assert r.headers["access-control-allow-origin"] == ALLOWED_ORIGIN


@pytest.mark.parametrize(
    ("status", "code"),
    [(401, "unauthorized"), (403, "forbidden"), (404, "not_found"), (405, "method_not_allowed"),
     (429, "rate_limited"), (400, "bad_request"), (409, "bad_request"), (413, "bad_request"),
     (415, "bad_request"), (422, "bad_request"), (499, "bad_request"),
     (500, "internal_error"), (503, "internal_error")],
)  # fmt: skip
def test_http_exception_status_mapping(real_stack: TestClient, status: int, code: str) -> None:
    r = real_stack.get(f"/api/v1/__status/{status}", headers={"Origin": ALLOWED_ORIGIN})
    assert r.status_code == status
    body = r.json()
    assert set(body) == {"detail", "code"} and body["code"] == code
    assert "English" not in body["detail"]  # only the Albanian texts from the mapping
    assert r.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
