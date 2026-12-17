"""`app.services.orders.change_status`: the transition table, restock on cancel, sold_count on delivery."""

import itertools

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ApiError
from app.models import Product
from app.models.order import ORDER_STATUSES, Order, OrderStatusHistory
from app.services.orders import ALLOWED_TRANSITIONS, change_status
from tests.factories import make_order, make_product

ALLOWED = {
    ("new", "confirmed"), ("new", "cancelled"),
    ("confirmed", "shipped"), ("confirmed", "cancelled"),
    ("shipped", "delivered"), ("shipped", "cancelled"),
}  # fmt: skip
ALL_PAIRS = list(itertools.product(ORDER_STATUSES, ORDER_STATUSES))


def test_table_is_exactly_the_contract() -> None:
    assert {(f, t) for f, tos in ALLOWED_TRANSITIONS.items() for t in tos} == ALLOWED


def _order(db: Session, status: str) -> tuple[Order, Product]:
    p = make_product(db, stock_qty=5, sold_count=1)
    order = make_order(db, items=[(p, 2)], status=status)
    db.commit()
    return order, p


def _history(db: Session, order: Order) -> list[tuple[str | None, str]]:
    rows = db.execute(
        select(OrderStatusHistory.from_status, OrderStatusHistory.to_status)
        .where(OrderStatusHistory.order_id == order.id)
        .order_by(OrderStatusHistory.id)
    ).all()
    return [tuple(r) for r in rows]  # type: ignore[misc]


@pytest.mark.parametrize(("frm", "to"), sorted(ALLOWED))
def test_allowed_transition(db: Session, frm: str, to: str) -> None:
    order, p = _order(db, frm)
    result = change_status(db, order.id, to, admin_id=7, note="Thirrëm klientin")
    assert result.status == to
    assert _history(db, order)[-1] == (frm, to)
    last = db.scalars(
        select(OrderStatusHistory).where(OrderStatusHistory.order_id == order.id).order_by(OrderStatusHistory.id.desc())
    ).first()
    assert last is not None and (last.changed_by_admin_id, last.note) == (7, "Thirrëm klientin")
    db.refresh(p)
    assert p.stock_qty == (7 if to == "cancelled" else 5)
    assert p.sold_count == (3 if to == "delivered" else 1)


@pytest.mark.parametrize(("frm", "to"), sorted(set(ALL_PAIRS) - ALLOWED) + [("new", "bogus")])
def test_rejected_transition(db: Session, frm: str, to: str) -> None:
    order, p = _order(db, frm)
    with pytest.raises(ApiError) as exc:
        change_status(db, order.id, to, admin_id=None)
    assert exc.value.status_code == 409
    assert exc.value.code == "invalid_status_transition"
    assert exc.value.extra == {"from": frm, "to": to}
    db.refresh(order)
    db.refresh(p)
    assert order.status == frm and p.stock_qty == 5 and p.sold_count == 1
    assert _history(db, order) == [(None, frm)]


def test_cancel_restocks_exactly_once(db: Session) -> None:
    order, p = _order(db, "confirmed")
    change_status(db, order.id, "cancelled", admin_id=1)
    with pytest.raises(ApiError) as exc:
        change_status(db, order.id, "cancelled", admin_id=1)
    assert exc.value.code == "invalid_status_transition"
    db.refresh(p)
    assert p.stock_qty == 7


def test_full_flow_then_delivered_is_terminal(db: Session) -> None:
    order, p = _order(db, "new")
    for to in ("confirmed", "shipped", "delivered"):
        change_status(db, order.id, to, admin_id=1)
    assert _history(db, order) == [
        (None, "new"), ("new", "confirmed"), ("confirmed", "shipped"), ("shipped", "delivered")
    ]
    with pytest.raises(ApiError):
        change_status(db, order.id, "cancelled", admin_id=1)
    db.refresh(p)
    assert (p.stock_qty, p.sold_count) == (5, 3)


def test_deleted_product_is_skipped_on_cancel(db: Session) -> None:
    a = make_product(db, stock_qty=1)
    b = make_product(db, stock_qty=1)
    order = make_order(db, items=[(a, 1), (b, 2)])
    db.delete(b)
    db.commit()
    change_status(db, order.id, "cancelled", admin_id=None)
    db.refresh(a)
    assert a.stock_qty == 2


def test_unknown_order_is_404(db: Session) -> None:
    with pytest.raises(ApiError) as exc:
        change_status(db, 987_654_321, "confirmed", admin_id=None)
    assert (exc.value.status_code, exc.value.code) == (404, "not_found")
