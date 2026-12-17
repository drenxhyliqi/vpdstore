"""POST /cart/quote and the pricing service."""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.factories import make_category, make_product, set_setting

URL = "/api/v1/cart/quote"
NOW = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)


def quote(client: TestClient, items: list[tuple[int, int]]):
    return client.post(URL, json={"items": [{"product_id": p, "quantity": q} for p, q in items]})


def test_quote_prices_from_db_with_delivery_fee(client: TestClient, db: Session) -> None:
    p = make_product(db, price_cents=1250, stock_qty=5, images=2, name="Gotë", slug="gote")
    r = quote(client, [(p.id, 2)])
    assert r.status_code == 200
    assert "public" not in r.headers.get("cache-control", "")
    assert r.json() == {
        "lines": [{
            "product_id": p.id, "slug": "gote", "name": "Gotë",
            "image_url": "/test/gote-0.webp", "unit_price_cents": 1250,
            "regular_price_cents": 1250, "quantity": 2, "available_qty": 5,
            "line_total_cents": 2500, "issue": None,
        }],
        "subtotal_cents": 2500, "delivery_fee_cents": 200, "total_cents": 2700,
        "free_delivery_threshold_cents": 5000,
    }  # fmt: skip


def test_delivery_fee_and_threshold_come_from_settings(client: TestClient, db: Session) -> None:
    set_setting(db, "delivery_fee_cents", 350)
    set_setting(db, "free_delivery_threshold_cents", 3000)
    p = make_product(db, price_cents=1000)
    below = quote(client, [(p.id, 2)]).json()
    assert (below["delivery_fee_cents"], below["total_cents"]) == (350, 2350)
    assert below["free_delivery_threshold_cents"] == 3000
    at = quote(client, [(p.id, 3)]).json()  # 3000 >= 3000: free
    assert (at["delivery_fee_cents"], at["total_cents"]) == (0, 3000)


def test_empty_cart_has_no_delivery_fee(client: TestClient) -> None:
    r = client.post(URL, json={"items": []})
    assert r.status_code == 200
    body = r.json()
    assert (body["lines"], body["subtotal_cents"], body["delivery_fee_cents"], body["total_cents"]) == (
        [], 0, 0, 0
    )


@pytest.mark.parametrize(
    ("moment", "expected"),
    [
        (NOW - timedelta(days=2), 1000),  # before the window
        (NOW, 700),  # inside
        (NOW + timedelta(days=5), 1000),  # exactly at sale_ends_at: over
    ],
)
def test_sale_price_only_inside_window(
    client: TestClient, db: Session, pin_now: Callable[[datetime], None], moment: datetime, expected: int
) -> None:
    p = make_product(
        db, price_cents=1000, sale_price_cents=700,
        sale_starts_at=NOW - timedelta(days=1), sale_ends_at=NOW + timedelta(days=5),
    )  # fmt: skip
    pin_now(moment)
    line = quote(client, [(p.id, 1)]).json()["lines"][0]
    assert (line["unit_price_cents"], line["regular_price_cents"]) == (expected, 1000)


def test_duplicate_lines_are_merged(client: TestClient, db: Session) -> None:
    a, b = make_product(db, price_cents=500), make_product(db, price_cents=300)
    body = quote(client, [(a.id, 2), (b.id, 1), (a.id, 3)]).json()
    assert [(l["product_id"], l["quantity"]) for l in body["lines"]] == [(a.id, 5), (b.id, 1)]
    assert body["subtotal_cents"] == 2800


def test_merged_quantity_over_10_is_422(client: TestClient, db: Session) -> None:
    a = make_product(db)
    assert quote(client, [(a.id, 6), (a.id, 5)]).status_code == 422


def test_issues(client: TestClient, db: Session) -> None:
    hidden_parent = make_category(db, is_active=False)
    hidden_child = make_category(db, parent=hidden_parent)
    ok = make_product(db, price_cents=1000, stock_qty=10)
    low = make_product(db, price_cents=1000, stock_qty=2)
    empty = make_product(db, price_cents=1000, stock_qty=0)
    inactive = make_product(db, price_cents=1000, is_active=False)
    in_hidden = make_product(db, price_cents=1000, category=hidden_child)
    missing_id = 2_000_000_000
    body = quote(
        client,
        [(ok.id, 1), (low.id, 5), (empty.id, 1), (inactive.id, 1), (in_hidden.id, 1), (missing_id, 1)],
    ).json()
    lines = {l["product_id"]: l for l in body["lines"]}
    assert lines[ok.id]["issue"] is None
    assert (lines[low.id]["issue"], lines[low.id]["quantity"], lines[low.id]["available_qty"]) == (
        "insufficient_stock", 2, 2
    )
    assert lines[low.id]["line_total_cents"] == 2000
    assert (lines[empty.id]["issue"], lines[empty.id]["quantity"]) == ("insufficient_stock", 0)
    for pid in (inactive.id, in_hidden.id, missing_id):
        assert lines[pid]["issue"] == "unavailable"
        assert (lines[pid]["quantity"], lines[pid]["line_total_cents"], lines[pid]["available_qty"]) == (0, 0, 0)
    assert lines[missing_id]["name"] == "" and lines[missing_id]["slug"] == ""
    assert body["subtotal_cents"] == 3000  # ok 1000 + low clamped 2000


def test_quote_never_changes_stock(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=3)
    quote(client, [(p.id, 3)])
    db.refresh(p)
    assert p.stock_qty == 3


@pytest.mark.parametrize(
    "items",
    [
        [{"product_id": 1, "quantity": 0}],
        [{"product_id": 1, "quantity": 11}],
        [{"product_id": 1, "quantity": "2"}],
        [{"product_id": 1, "quantity": 1.0}],
        [{"product_id": 0, "quantity": 1}],
        [{"product_id": 2**31, "quantity": 1}],
        [{"product_id": 1, "quantity": 1, "unit_price_cents": 1}],
        [{"product_id": i, "quantity": 1} for i in range(1, 52)],
    ],
)
def test_quote_limits(client: TestClient, items: list) -> None:
    assert client.post(URL, json={"items": items}).status_code == 422


def test_quote_accepts_50_lines(client: TestClient, db: Session) -> None:
    cat = make_category(db)
    ids = [make_product(db, category=cat, price_cents=100).id for _ in range(50)]
    r = quote(client, [(i, 1) for i in ids])
    assert r.status_code == 200 and r.json()["subtotal_cents"] == 5000
