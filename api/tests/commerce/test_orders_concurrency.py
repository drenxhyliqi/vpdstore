"""Real races on real committing connections (`committing` fixture): row locks and advisory locks.

Each thread has its own TestClient; `get_db` opens a new Session (own connection) per request, so
the requests really run concurrently against Postgres and wait on each other's locks.
"""

import threading
from collections import Counter
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.main import app
from app.models import Product
from app.models.order import Order, OrderItem, OrderStatusHistory
from app.services.orders import change_status
from tests.commerce.conftest import Committing, new_key, order_body
from tests.factories import make_order, make_product


def race(requests: list[tuple[dict[str, Any], str]]) -> list[Any]:
    """Sends all requests at once (barrier), one thread each. Returns the responses in order."""
    barrier = threading.Barrier(len(requests))
    results: list[Any] = [None] * len(requests)

    def run(i: int, body: dict[str, Any], key: str) -> None:
        client = TestClient(app)
        barrier.wait()
        try:
            results[i] = client.post("/api/v1/orders", json=body, headers={"Idempotency-Key": key})
        except Exception as exc:  # surfaced by the asserts below
            results[i] = exc

    threads = [threading.Thread(target=run, args=(i, b, k)) for i, (b, k) in enumerate(requests)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    return results


def _setup_product(committing: Committing, stock_qty: int) -> int:
    with committing.session() as s:
        p = make_product(s, price_cents=1000, stock_qty=stock_qty)
        s.commit()
        return p.id


def _state(committing: Committing, product_id: int) -> tuple[int, int, int]:
    with committing.session() as s:
        stock = s.scalar(select(Product.stock_qty).where(Product.id == product_id))
        orders = s.scalar(select(func.count()).select_from(Order))
        sold = s.scalar(
            select(func.coalesce(func.sum(OrderItem.quantity), 0)).where(OrderItem.product_id == product_id)
        )
        return stock, orders, sold  # type: ignore[return-value]


@pytest.mark.parametrize(("threads", "stock"), [(2, 1), (8, 1), (8, 3)])
def test_race_for_the_last_units(committing: Committing, threads: int, stock: int) -> None:
    pid = _setup_product(committing, stock)
    results = race([(order_body([(pid, 1)]), new_key()) for _ in range(threads)])
    statuses = Counter(r.status_code for r in results)
    assert statuses == {201: stock, 409: threads - stock}, results
    for r in results:
        if r.status_code == 409:
            assert r.json() == {
                "detail": r.json()["detail"], "code": "out_of_stock", "extra": {"product_ids": [pid]}
            }
    stock_left, orders, sold = _state(committing, pid)
    assert (stock_left, orders, sold) == (0, stock, stock)


def test_race_two_products_in_opposite_order_no_deadlock(committing: Committing) -> None:
    a = _setup_product(committing, 4)
    b = _setup_product(committing, 4)
    requests = [
        (order_body([(a, 1), (b, 1)] if i % 2 else [(b, 1), (a, 1)]), new_key()) for i in range(8)
    ]
    results = race(requests)
    assert Counter(r.status_code for r in results) == {201: 4, 409: 4}
    assert _state(committing, a)[0] == 0 and _state(committing, b)[0] == 0


def test_same_key_same_body_at_the_same_time(committing: Committing) -> None:
    pid = _setup_product(committing, 5)
    key = new_key()
    body = order_body([(pid, 2)])
    results = race([(body, key), (body, key)])
    assert [r.status_code for r in results] == [201, 201], results
    assert results[0].json() == results[1].json()
    stock_left, orders, _ = _state(committing, pid)
    assert (stock_left, orders) == (3, 1)
    with committing.session() as s:
        assert s.scalar(select(func.count()).select_from(OrderStatusHistory)) == 1


def test_same_key_different_bodies_at_the_same_time(committing: Committing) -> None:
    pid = _setup_product(committing, 5)
    key = new_key()
    results = race([
        (order_body([(pid, 1)]), key), (order_body([(pid, 1)], address="Rr. Tjetër 5"), key)
    ])  # fmt: skip
    codes = sorted((r.status_code, r.json().get("code")) for r in results)
    assert codes == [(201, None), (409, "idempotency_conflict")]
    assert _state(committing, pid)[:2] == (4, 1)


def test_concurrent_cancels_restock_once(committing: Committing) -> None:
    with committing.session() as s:
        p = make_product(s, stock_qty=0)
        order = make_order(s, items=[(p, 3)])
        s.commit()
        pid, oid = p.id, order.id

    barrier = threading.Barrier(4)
    outcomes: list[str] = []

    def cancel() -> None:
        with committing.session() as s:
            barrier.wait()
            try:
                change_status(s, oid, "cancelled", admin_id=None)
                outcomes.append("ok")
            except Exception as exc:  # ApiError 409 for the losers
                outcomes.append(getattr(exc, "code", repr(exc)))

    threads = [threading.Thread(target=cancel) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    assert sorted(outcomes) == ["invalid_status_transition"] * 3 + ["ok"]
    assert _state(committing, pid)[0] == 3
