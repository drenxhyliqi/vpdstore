"""QA Wave 1 review (docs/reviews/2026-12-17-wave1.md). Each test proves one finding or one property.

Tests for findings that are not fixed yet are `xfail(strict=True)`: they fail today, and the suite
turns red the moment a fix lands so the owner removes the marker.
"""

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.main import app, create_app
from app.services.catalog import ProductQuery, list_products
from tests.factories import make_category, make_product

API = "/api/v1"
NOW = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
GOOD_ORIGIN = get_settings().cors_origins[0]


@pytest.fixture
def raw_client(client: TestClient) -> TestClient:
    """The real app on the test session (the `client` fixture installs the DB override), but
    returning 500 responses instead of re-raising, so a test can assert on them."""
    return TestClient(app, raise_server_exceptions=False)


# --- Finding A: the catch-all 500 runs outside CORSMiddleware --------------------------------------


@pytest.mark.xfail(strict=True, reason="Finding A: 500 bodies carry no CORS headers (backend)")
def test_500_response_is_readable_cross_origin() -> None:
    test_app = create_app()

    @test_app.get(f"{API}/__qa_boom")
    def boom() -> None:
        raise RuntimeError("boom")

    r = TestClient(test_app, raise_server_exceptions=False).get(
        f"{API}/__qa_boom", headers={"Origin": GOOD_ORIGIN}
    )
    assert r.status_code == 500
    assert r.json()["code"] == "internal_error"
    assert r.headers.get("access-control-allow-origin") == GOOD_ORIGIN


# --- Finding B: Starlette 404/405 bodies have no `code` --------------------------------------------


@pytest.mark.xfail(strict=True, reason="Finding B: unknown route 404 has no `code` (backend)")
def test_unknown_route_has_contract_error_body(raw_client: TestClient) -> None:
    r = raw_client.get(f"{API}/does-not-exist")
    assert r.status_code == 404
    assert set(r.json()) >= {"detail", "code"}


@pytest.mark.xfail(strict=True, reason="Finding B: 405 has no `code` (backend)")
def test_method_not_allowed_has_contract_error_body(raw_client: TestClient) -> None:
    r = raw_client.delete(f"{API}/products")
    assert r.status_code == 405
    assert set(r.json()) >= {"detail", "code"}
    assert "GET" in r.headers.get("allow", "")


# --- Finding C: client input that reaches Postgres and 500s ----------------------------------------


@pytest.mark.xfail(strict=True, reason="Finding C1: NUL byte in a text param is a 500 (backend)")
@pytest.mark.parametrize(
    ("path", "params"),
    [
        (f"{API}/products", {"q": "a\x00b"}),
        (f"{API}/products", {"brand": "a\x00b"}),
        (f"{API}/search/suggest", {"q": "a\x00b"}),
        (f"{API}/products/a%00b", {}),
    ],
)
def test_nul_byte_is_a_client_error(raw_client: TestClient, path: str, params: dict) -> None:
    r = raw_client.get(path, params=params)
    assert r.status_code < 500, r.text


@pytest.mark.xfail(strict=True, reason="Finding C2: price filter above int4 is a 500 (backend)")
@pytest.mark.parametrize("param", ["min_price", "max_price"])
@pytest.mark.parametrize("value", [2_147_483_648, 10**20])
def test_price_filter_overflow_is_a_client_error(
    raw_client: TestClient, param: str, value: int
) -> None:
    r = raw_client.get(f"{API}/products", params={param: value})
    assert r.status_code == 422, r.text


def test_price_filter_at_int4_max_is_fine(db: Session, client: TestClient) -> None:
    make_product(db, price_cents=1000)
    r = client.get(f"{API}/products", params={"max_price": 2_147_483_647})
    assert r.status_code == 200 and r.json()["total"] == 1


# --- Finding D: /products?q= cannot use the trigram index -----------------------------------------


def _explain_products_query(db: Session, q: str) -> str:
    """EXPLAIN (with seqscan disabled) the exact product SELECT that `list_products` sends."""
    connection = db.connection()
    captured: list[tuple[str, object]] = []

    def capture(_conn, _cursor, statement, parameters, _context, _many) -> None:
        if "FROM products" in statement and "LIMIT" in statement:
            captured.append((statement, parameters))

    event.listen(connection, "before_cursor_execute", capture)
    try:
        list_products(db, ProductQuery(q=q), NOW)
    finally:
        event.remove(connection, "before_cursor_execute", capture)
    statement, parameters = captured[0]
    raw = connection.connection.driver_connection
    raw.execute("SET LOCAL enable_seqscan = off")
    rows = raw.execute("EXPLAIN " + statement, parameters).fetchall()
    return "\n".join(r[0] for r in rows)


@pytest.mark.xfail(
    strict=True, reason="Finding D: OR lower(sku) = q has no index, forcing a seq scan (backend)"
)
def test_products_search_uses_the_trigram_index(db: Session) -> None:
    make_product(db, name="Çajnik qelqi me filtër")
    plan = _explain_products_query(db, "cajnik")
    assert "ix_products_name_search" in plan, plan


# --- Verified properties (pass today; guard against regressions) -----------------------------------


@pytest.mark.parametrize("q", ["%", "_", "%%", "\\", "\\%"])
def test_like_wildcards_match_literally(db: Session, client: TestClient, q: str) -> None:
    """The existing test (`q=100%` on names without "100") would pass even without escaping.
    Here an unescaped `%`/`_` would match every product."""
    cat = make_category(db)
    make_product(db, category=cat, name="Blender Nexser")
    make_product(db, category=cat, name="Gotë uji")
    r = client.get(f"{API}/products", params={"q": q})
    assert r.status_code == 200 and r.json()["items"] == [], r.json()
    r = client.get(f"{API}/search/suggest", params={"q": q * 2})
    assert r.status_code == 200 and r.json()["products"] == []


def test_literal_percent_in_a_name_is_found(db: Session, client: TestClient) -> None:
    make_product(db, slug="pct", name="Ulje 100% natyrale")
    make_product(db, slug="other", name="Ulje ulliri 250 ml")  # "1000" would be a fuzzy (typo) match
    r = client.get(f"{API}/products", params={"q": "100%"})
    assert [i["slug"] for i in r.json()["items"]] == ["pct"]


@pytest.mark.parametrize(
    "q", ["x" * 200, "🙂🙂🙂", "'; DROP TABLE products; --", "   ", " ".join(["ab"] * 66)]
)
def test_odd_search_input_is_not_an_error(db: Session, client: TestClient, q: str) -> None:
    make_product(db, name="Blender Nexser")
    assert client.get(f"{API}/products", params={"q": q, "sort": "relevance"}).status_code == 200
    assert client.get(f"{API}/search/suggest", params={"q": q}).status_code == 200


def test_cors_allows_only_configured_origins(raw_client: TestClient) -> None:
    good = raw_client.get(f"{API}/health", headers={"Origin": GOOD_ORIGIN})
    assert good.headers.get("access-control-allow-origin") == GOOD_ORIGIN
    for origin in ("https://evil.example", "null", GOOD_ORIGIN + ".evil.example"):
        r = raw_client.get(f"{API}/health", headers={"Origin": origin})
        assert "access-control-allow-origin" not in r.headers, origin
        pre = raw_client.options(
            f"{API}/products",
            headers={"Origin": origin, "Access-Control-Request-Method": "POST"},
        )
        assert pre.status_code == 400
        assert "access-control-allow-origin" not in pre.headers


def test_error_responses_are_never_publicly_cached(raw_client: TestClient) -> None:
    for path, params in [
        (f"{API}/products/nope", {}),
        (f"{API}/products", {"page_size": 49}),
        (f"{API}/products", {"q": "a\x00b"}),
    ]:
        r = raw_client.get(path, params=params)
        assert r.status_code >= 400
        assert "public" not in r.headers.get("cache-control", ""), (path, r.headers)
