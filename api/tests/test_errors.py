"""The shared error body (app.core.errors). Throwaway routes live on a separate test app only."""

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


def test_validation_keeps_fastapi_default(error_client: TestClient) -> None:
    r = error_client.get("/typed", params={"n": "x"})
    assert r.status_code == 422
    body = r.json()
    assert set(body) == {"detail"} and isinstance(body["detail"], list)
    assert body["detail"][0]["loc"] == ["query", "n"]


def test_real_app_validation_keeps_default_shape(client: TestClient) -> None:
    r = client.get("/api/v1/products", params={"page": 0})
    assert r.status_code == 422
    assert set(r.json()) == {"detail"} and isinstance(r.json()["detail"], list)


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
