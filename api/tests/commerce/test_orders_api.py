"""POST /orders on the rollback `client`/`db` fixtures.

The order service rolls back on 409s (releasing row locks at once). Under the `db` fixture a
rollback undoes everything since the last commit, so tests `db.commit()` after their setup (it only
releases a savepoint; the outer transaction is still rolled back after the test).
"""

import re
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.ratelimit import SlidingWindowLimiter, ip_hash
from app.models import Product
from app.models.order import Order, OrderItem, OrderStatusHistory
from app.services import orders as orders_service
from tests.commerce.conftest import new_key, order_body, post_order
from tests.factories import make_category, make_product, set_setting

NOW = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)


def count_orders(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(Order)) or 0


def stock(db: Session, product: Product) -> int:
    db.expire(product)
    return db.scalar(select(Product.stock_qty).where(Product.id == product.id)) or 0


# --- happy path -----------------------------------------------------------------------------------


def test_creates_order_with_snapshots_history_and_stock(client: TestClient, db: Session) -> None:
    a = make_product(db, name="Tenxhere", sku="TX-1", price_cents=1500, stock_qty=5)
    b = make_product(db, name="Gotë", sku="GT-1", price_cents=400, stock_qty=3)
    db.commit()
    key = new_key()
    r = post_order(
        client,
        order_body([(a.id, 2), (b.id, 1), (a.id, 1)], email=" Arta@Example.COM ", note="  "),
        key,
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert set(body) == {"order_number", "total_cents"}
    assert re.fullmatch(r"VPD-\d{4}-\d{6,}", body["order_number"])
    assert body["total_cents"] == 3 * 1500 + 400 + 200  # 4900 < 5000: + 200 fee
    order = db.scalars(select(Order).where(Order.order_number == body["order_number"])).one()
    assert body["total_cents"] == order.total_cents == 4900 + 200
    assert (order.subtotal_cents, order.delivery_fee_cents) == (4900, 200)
    assert (order.status, order.payment_method, order.phone) == ("new", "cod", "+38344123456")
    assert (order.email, order.note) == ("arta@example.com", None)
    assert str(order.idempotency_key) == key and re.fullmatch(r"[0-9a-f]{64}", order.request_hash)
    assert order.ip_hash == ip_hash("testclient")
    items = db.scalars(select(OrderItem).where(OrderItem.order_id == order.id).order_by(OrderItem.id)).all()
    assert [(i.product_id, i.product_name, i.sku, i.unit_price_cents, i.quantity, i.line_total_cents) for i in items] == [
        (a.id, "Tenxhere", "TX-1", 1500, 3, 4500),
        (b.id, "Gotë", "GT-1", 400, 1, 400),
    ]
    history = db.scalars(select(OrderStatusHistory).where(OrderStatusHistory.order_id == order.id)).all()
    assert [(h.from_status, h.to_status, h.changed_by_admin_id) for h in history] == [(None, "new", None)]
    assert (stock(db, a), stock(db, b)) == (2, 2)
    assert "public" not in r.headers.get("cache-control", "")


def test_order_numbers_come_from_the_sequence(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=10)
    db.commit()
    n1 = post_order(client, order_body([(p.id, 1)])).json()["order_number"]
    n2 = post_order(client, order_body([(p.id, 1)])).json()["order_number"]
    assert int(n2.rsplit("-", 1)[1]) > int(n1.rsplit("-", 1)[1])


# --- prices ---------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "extra",
    [
        {"total_cents": 1},
        {"subtotal_cents": 1},
        {"delivery_fee_cents": 0},
    ],
)
def test_client_price_fields_on_order_are_rejected(client: TestClient, db: Session, extra: dict) -> None:
    p = make_product(db, price_cents=9999)
    db.commit()
    r = post_order(client, order_body([(p.id, 1)], **extra))
    assert r.status_code == 422
    assert count_orders(db) == 0


@pytest.mark.parametrize("field", ["unit_price_cents", "price_cents", "line_total_cents", "price"])
def test_client_price_fields_on_items_are_rejected(client: TestClient, db: Session, field: str) -> None:
    p = make_product(db, price_cents=9999, stock_qty=5)
    db.commit()
    body = order_body([(p.id, 1)])
    body["items"][0][field] = 1
    assert post_order(client, body).status_code == 422
    assert count_orders(db) == 0 and stock(db, p) == 5


def test_total_equals_db_price(client: TestClient, db: Session) -> None:
    p = make_product(db, price_cents=2990, stock_qty=5)
    db.commit()
    r = post_order(client, order_body([(p.id, 2)]))
    assert r.json()["total_cents"] == 5980  # >= 5000: free delivery


@pytest.mark.parametrize(
    ("moment", "unit"),
    [(NOW - timedelta(days=2), 1000), (NOW, 700), (NOW + timedelta(days=5), 1000)],
)
def test_sale_price_only_inside_window(
    client: TestClient, db: Session, pin_now: Callable[[datetime], None], moment: datetime, unit: int
) -> None:
    set_setting(db, "free_delivery_threshold_cents", 100_000)
    p = make_product(
        db, price_cents=1000, sale_price_cents=700,
        sale_starts_at=NOW - timedelta(days=1), sale_ends_at=NOW + timedelta(days=5),
    )  # fmt: skip
    db.commit()
    pin_now(moment)
    r = post_order(client, order_body([(p.id, 2)]))
    assert r.status_code == 201
    assert r.json()["total_cents"] == unit * 2 + 200
    item = db.scalars(select(OrderItem).where(OrderItem.product_id == p.id)).one()
    assert item.unit_price_cents == unit


def test_delivery_fee_and_threshold_from_settings(client: TestClient, db: Session) -> None:
    set_setting(db, "delivery_fee_cents", 450)
    set_setting(db, "free_delivery_threshold_cents", 2000)
    p = make_product(db, price_cents=1000, stock_qty=10)
    db.commit()
    assert post_order(client, order_body([(p.id, 1)])).json()["total_cents"] == 1450
    assert post_order(client, order_body([(p.id, 2)])).json()["total_cents"] == 2000


# --- stock ----------------------------------------------------------------------------------------


def test_out_of_stock_409_lists_products_and_changes_nothing(client: TestClient, db: Session) -> None:
    hidden = make_category(db, is_active=False)
    ok = make_product(db, stock_qty=5)
    short = make_product(db, stock_qty=1)
    inactive = make_product(db, is_active=False)
    in_hidden = make_product(db, category=hidden)
    db.commit()
    r = post_order(client, order_body([(ok.id, 1), (short.id, 2), (inactive.id, 1), (in_hidden.id, 1), (999_999_999, 1)]))
    assert r.status_code == 409
    assert r.json()["code"] == "out_of_stock"
    assert r.json()["extra"] == {"product_ids": sorted([short.id, inactive.id, in_hidden.id, 999_999_999])}
    assert r.json()["detail"]
    assert count_orders(db) == 0 and stock(db, ok) == 5 and stock(db, short) == 1


def test_merged_quantity_over_10_is_422(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=50)
    db.commit()
    assert post_order(client, order_body([(p.id, 6), (p.id, 5)])).status_code == 422


@pytest.mark.parametrize("n", [0, 51])
def test_item_count_limits(client: TestClient, n: int) -> None:
    assert post_order(client, order_body([(i + 1, 1) for i in range(n)])).status_code == 422


# --- idempotency ----------------------------------------------------------------------------------


def test_same_key_same_body_returns_original(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    key = new_key()
    body = order_body([(p.id, 2)])
    first = post_order(client, body, key)
    # Equivalent after normalisation: other phone format, padding, split lines.
    same = order_body([(p.id, 1), (p.id, 1)], phone="+383 44 123-456", full_name="  Arta Krasniqi ")
    again = post_order(client, same, key)
    assert first.status_code == again.status_code == 201
    assert again.json() == first.json()
    assert count_orders(db) == 1 and stock(db, p) == 3


def test_honeypot_value_is_not_part_of_the_hash(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    key = new_key()
    first = post_order(client, order_body([(p.id, 1)]), key)
    assert post_order(client, order_body([(p.id, 1)], website=""), key).json() == first.json()


def test_same_key_edited_address_is_conflict(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    key = new_key()
    assert post_order(client, order_body([(p.id, 1)]), key).status_code == 201
    r = post_order(client, order_body([(p.id, 1)], address="Rr. Tjetër 5"), key)
    assert r.status_code == 409
    assert r.json()["code"] == "idempotency_conflict" and "extra" not in r.json()
    assert count_orders(db) == 1 and stock(db, p) == 4


def test_key_reusable_after_422(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    key = new_key()
    assert post_order(client, order_body([(p.id, 1)], city="Beograd"), key).status_code == 422
    assert post_order(client, order_body([(p.id, 1)], phone="123"), key).status_code == 422
    assert post_order(client, order_body([(p.id, 1)]), key).status_code == 201


def test_key_reusable_after_out_of_stock(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=2)
    db.commit()
    key = new_key()
    assert post_order(client, order_body([(p.id, 3)]), key).status_code == 409
    r = post_order(client, order_body([(p.id, 2)]), key)
    assert r.status_code == 201 and stock(db, p) == 0


@pytest.mark.parametrize(
    "key",
    [
        None,
        "",
        "not-a-uuid",
        "6f1c2a3e-2b7d-11ee-be56-0242ac120002",  # v1
        "6f1c2a3e2b7d4ee8be560242ac120002",  # no hyphens
        "{6f1c2a3e-2b7d-4ee8-be56-0242ac120002}",
        "6f1c2a3e-2b7d-4ee8-7e56-0242ac120002",  # bad variant
        "6f1c2a3e-2b7d-4ee8-be56-0242ac120002 x",
    ],
)
def test_missing_or_malformed_key_is_422(client: TestClient, db: Session, key: str | None) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    headers = {} if key is None else {"Idempotency-Key": key}
    r = client.post("/api/v1/orders", json=order_body([(p.id, 1)]), headers=headers)
    assert r.status_code == 422
    assert count_orders(db) == 0


def test_uppercase_key_is_accepted_and_same_as_lowercase(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    key = new_key()
    first = post_order(client, order_body([(p.id, 1)]), key.upper())
    assert first.status_code == 201
    assert post_order(client, order_body([(p.id, 1)]), key).json() == first.json()
    assert count_orders(db) == 1


def test_unique_violation_on_key_falls_back_to_replay(
    client: TestClient, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Defence in depth: if the lookup ever missed an existing key, the unique constraint catches
    it and the replay rule still applies."""
    p = make_product(db, stock_qty=5)
    db.commit()
    key = new_key()
    first = post_order(client, order_body([(p.id, 1)]), key).json()

    real_replay = orders_service._replay
    calls = {"n": 0}

    def blind_first_lookup(session, order):  # type: ignore[no-untyped-def]
        calls["n"] += 1
        return None if calls["n"] == 1 else real_replay(session, order)

    monkeypatch.setattr(orders_service, "_replay", blind_first_lookup)
    r = post_order(client, order_body([(p.id, 1)]), key)
    assert r.status_code == 201 and r.json() == first and calls["n"] == 2
    assert count_orders(db) == 1 and stock(db, p) == 4

    calls["n"] = 0
    r = post_order(client, order_body([(p.id, 1)], address="Rr. Tjetër 5"), key)
    assert r.status_code == 409 and r.json()["code"] == "idempotency_conflict"


# --- honeypot -------------------------------------------------------------------------------------


def test_honeypot_fakes_success_and_stores_nothing(client: TestClient, db: Session) -> None:
    p = make_product(db, price_cents=1000, stock_qty=5)
    db.commit()
    key = new_key()
    r = post_order(client, order_body([(p.id, 2)], website="http://spam.example"), key)
    assert r.status_code == 201
    body = r.json()
    assert set(body) == {"order_number", "total_cents"}
    assert re.fullmatch(r"VPD-\d{4}-\d{6}", body["order_number"])
    assert body["total_cents"] == 2200
    assert count_orders(db) == 0 and stock(db, p) == 5
    assert db.scalar(select(func.count()).select_from(OrderStatusHistory)) == 0
    # No key stored: the same key still works for a real order.
    assert post_order(client, order_body([(p.id, 2)]), key).status_code == 201


def test_honeypot_still_validates(client: TestClient, db: Session) -> None:
    p = make_product(db)
    db.commit()
    assert post_order(client, order_body([(p.id, 1)], website="x", phone="1")).status_code == 422


# --- phone / city / text --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "stored"),
    [
        ("044123456", "+38344123456"),
        ("044 123 456", "+38344123456"),
        ("044-123-456", "+38344123456"),
        ("(044) 123.456", "+38344123456"),
        ("044/123/456", "+38344123456"),
        ("+38349123456", "+38349123456"),
        ("+383 43 123 456", "+38343123456"),
        ("0038345123456", "+38345123456"),
        ("038123456", "+38338123456"),  # landline Prishtinë
        ("+383 29 123 456", "+38329123456"),  # landline Prizren
    ],
)
def test_phone_formats_normalise(client: TestClient, db: Session, raw: str, stored: str) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    r = post_order(client, order_body([(p.id, 1)], phone=raw))
    assert r.status_code == 201, r.text
    order = db.scalars(select(Order).where(Order.order_number == r.json()["order_number"])).one()
    assert order.phone == stored  # passes ck_orders_phone_normalised, or the insert would fail


@pytest.mark.parametrize(
    "raw",
    ["", "044", "041123456", "04412345", "0441234567", "+38544123456", "+383 44 123 456 7",
     "44123456", "o44123456", "٠٤٤١٢٣٤٥٦", "044_123_456", "018123456"],
)  # fmt: skip
def test_invalid_phone_is_422(client: TestClient, db: Session, raw: str) -> None:
    p = make_product(db)
    db.commit()
    assert post_order(client, order_body([(p.id, 1)], phone=raw)).status_code == 422


def test_city_must_be_in_settings(client: TestClient, db: Session) -> None:
    set_setting(db, "delivery_cities", ["Prizren"])
    p = make_product(db)
    db.commit()
    r = post_order(client, order_body([(p.id, 1)], city="Prishtinë"))
    assert r.status_code == 422
    assert r.json()["detail"][0]["loc"] == ["body", "city"]
    assert post_order(client, order_body([(p.id, 1)], city="Prizren")).status_code == 201


@pytest.mark.parametrize(
    "overrides",
    [
        {"full_name": "A"},
        {"full_name": "A" * 121},
        {"full_name": "Arta\x00 K"},
        {"address": "Rr."},
        {"address": "A" * 301},
        {"note": "x" * 1001},
        {"note": "nul\x00"},
        {"email": "not-an-email"},
        {"email": "a@b.c" + "x" * 250},
        {"city": "Prish\ntinë"},
        {"website": 1},
    ],
)
def test_text_limits(client: TestClient, db: Session, overrides: dict) -> None:
    p = make_product(db)
    db.commit()
    assert post_order(client, order_body([(p.id, 1)], **overrides)).status_code == 422


def test_note_keeps_newlines(client: TestClient, db: Session) -> None:
    p = make_product(db)
    db.commit()
    r = post_order(client, order_body([(p.id, 1)], note="Kati 2\nZilja e dytë"))
    assert r.status_code == 201
    assert db.scalars(select(Order.note)).one() == "Kati 2\nZilja e dytë"


# --- rate limit -----------------------------------------------------------------------------------


def test_sixth_request_in_a_minute_is_429(
    client: TestClient, db: Session, use_limiter: Callable[[SlidingWindowLimiter], None]
) -> None:
    use_limiter(SlidingWindowLimiter(5, 60))
    p = make_product(db, stock_qty=50)
    db.commit()
    for _ in range(3):
        assert post_order(client, order_body([(p.id, 1)])).status_code == 201
    for _ in range(2):  # honeypot hits count too
        assert post_order(client, order_body([(p.id, 1)], website="x")).status_code == 201
    r = post_order(client, order_body([(p.id, 1)]))
    assert r.status_code == 429
    assert r.json()["code"] == "rate_limited"
    assert 1 <= int(r.headers["retry-after"]) <= 60
    assert count_orders(db) == 3


def test_invalid_bodies_do_not_count(
    client: TestClient, db: Session, use_limiter: Callable[[SlidingWindowLimiter], None]
) -> None:
    use_limiter(SlidingWindowLimiter(5, 60))
    p = make_product(db)
    db.commit()
    for _ in range(10):
        assert post_order(client, order_body([(p.id, 1)], phone="1")).status_code == 422
    assert post_order(client, order_body([(p.id, 1)])).status_code == 201


def test_forwarded_for_ignored_without_trusted_proxies(
    client: TestClient, db: Session, use_limiter: Callable[[SlidingWindowLimiter], None],
    monkeypatch: pytest.MonkeyPatch,
) -> None:  # fmt: skip
    monkeypatch.setattr(get_settings(), "trusted_proxy_hops", 0)
    use_limiter(SlidingWindowLimiter(1, 60))
    p = make_product(db, stock_qty=10)
    db.commit()
    assert post_order(client, order_body([(p.id, 1)]), **{"X-Forwarded-For": "1.1.1.1"}).status_code == 201
    r = post_order(client, order_body([(p.id, 1)]), **{"X-Forwarded-For": "2.2.2.2"})
    assert r.status_code == 429  # same socket peer


def test_forwarded_for_used_with_one_trusted_proxy(
    client: TestClient, db: Session, use_limiter: Callable[[SlidingWindowLimiter], None],
    monkeypatch: pytest.MonkeyPatch,
) -> None:  # fmt: skip
    monkeypatch.setattr(get_settings(), "trusted_proxy_hops", 1)
    use_limiter(SlidingWindowLimiter(1, 60))
    p = make_product(db, stock_qty=10)
    db.commit()
    # The client can prepend anything; the proxy appends the real address, which is what counts.
    xff = lambda ip: {"X-Forwarded-For": f"9.9.9.9, {ip}"}  # noqa: E731
    r1 = post_order(client, order_body([(p.id, 1)]), **xff("1.1.1.1"))
    assert r1.status_code == 201
    assert post_order(client, order_body([(p.id, 1)]), **xff("2.2.2.2")).status_code == 201
    assert post_order(client, order_body([(p.id, 1)]), **xff("1.1.1.1")).status_code == 429
    order = db.scalars(select(Order).where(Order.order_number == r1.json()["order_number"])).one()
    assert order.ip_hash == ip_hash("1.1.1.1")


# --- CORS -----------------------------------------------------------------------------------------


def test_cors_preflight_for_orders_allows_idempotency_key(client: TestClient) -> None:
    origin = get_settings().cors_origins[0]
    r = client.options(
        "/api/v1/orders",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type, idempotency-key",
        },
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == origin
    allowed = {h.strip().lower() for h in r.headers["access-control-allow-headers"].split(",")}
    assert {"content-type", "idempotency-key"} <= allowed
