"""Order models and migration 0003: CHECK constraints, FK behaviour, the order-number sequence."""

import pytest
from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models import Order, OrderItem, OrderStatusHistory, Product
from app.models.order import ORDER_NUMBER_SEQ, format_order_number
from tests.factories import make_order, make_product


def assert_check_fails(db: Session, sql: str, params: dict, constraint: str) -> None:
    with pytest.raises(IntegrityError) as exc:
        with db.begin_nested():
            db.execute(text(sql), params)
    assert constraint in str(exc.value)


# --- order number -------------------------------------------------------------------------------


def test_format_order_number() -> None:
    assert format_order_number(2026, 123) == "VPD-2026-000123"
    assert format_order_number(2026, 1) == "VPD-2026-000001"
    assert format_order_number(2027, 999_999) == "VPD-2027-999999"
    assert format_order_number(2030, 1_234_567) == "VPD-2030-1234567"


def test_order_number_sequence_increments(db: Session) -> None:
    first = db.execute(select(ORDER_NUMBER_SEQ.next_value())).scalar_one()
    second = db.execute(text("SELECT nextval('order_number_seq')")).scalar_one()
    assert second == first + 1


# --- valid rows and defaults --------------------------------------------------------------------


def test_make_order_builds_consistent_order(db: Session) -> None:
    p1 = make_product(db, price_cents=1250)
    p2 = make_product(db, price_cents=990)
    order = make_order(db, items=[(p1, 2), (p2, 3)], delivery_fee_cents=200)
    db.expire_all()

    loaded = db.execute(
        select(Order)
        .where(Order.id == order.id)
        .options(selectinload(Order.items), selectinload(Order.history))
    ).scalar_one()
    assert loaded.status == "new"
    assert loaded.payment_method == "cod"
    assert loaded.subtotal_cents == 2 * 1250 + 3 * 990
    assert loaded.total_cents == loaded.subtotal_cents + 200
    assert [i.product_id for i in loaded.items] == [p1.id, p2.id]
    assert [(h.from_status, h.to_status) for h in loaded.history] == [(None, "new")]
    assert loaded.created_at.tzinfo is not None


def test_relationships_are_raise_loaded(db: Session) -> None:
    order = make_order(db)
    db.expire_all()
    fresh = db.get(Order, order.id)
    assert fresh is not None
    with pytest.raises(Exception, match="lazy='raise'"):
        _ = fresh.items


def test_server_defaults_for_status_and_payment(db: Session) -> None:
    row = db.execute(
        text(
            "INSERT INTO orders (order_number, customer_name, phone, city, address, subtotal_cents,"
            " delivery_fee_cents, total_cents, idempotency_key, request_hash)"
            " VALUES ('VPD-2026-900001', 'A', '+38344111222', 'Prishtinë', 'Rr. 1', 1000, 200, 1200,"
            " gen_random_uuid(), repeat('a', 64)) RETURNING status, payment_method"
        )
    ).one()
    assert tuple(row) == ("new", "cod")


def test_changed_by_admin_id_has_no_fk_yet(db: Session) -> None:
    order = make_order(db)
    db.add(
        OrderStatusHistory(
            order_id=order.id, from_status="new", to_status="confirmed", changed_by_admin_id=987654
        )
    )
    db.flush()


# --- orders CHECKs ------------------------------------------------------------------------------


@pytest.mark.parametrize("status", ["New", "pending", "anuluar", ""])
def test_order_status_check(db: Session, status: str) -> None:
    order = make_order(db)
    assert_check_fails(
        db, "UPDATE orders SET status = :v WHERE id = :id", {"v": status, "id": order.id},
        "ck_orders_status_allowed",
    )


@pytest.mark.parametrize("status", ["new", "confirmed", "shipped", "delivered", "cancelled"])
def test_order_status_allowed_values(db: Session, status: str) -> None:
    order = make_order(db)
    db.execute(text("UPDATE orders SET status = :v WHERE id = :id"), {"v": status, "id": order.id})


def test_payment_method_check(db: Session) -> None:
    order = make_order(db)
    assert_check_fails(
        db, "UPDATE orders SET payment_method = 'card' WHERE id = :id", {"id": order.id},
        "ck_orders_payment_method_allowed",
    )


def test_total_identity_check(db: Session) -> None:
    order = make_order(db)
    assert_check_fails(
        db, "UPDATE orders SET total_cents = total_cents - 1 WHERE id = :id", {"id": order.id},
        "ck_orders_total_is_sum",
    )
    assert_check_fails(
        db, "UPDATE orders SET delivery_fee_cents = delivery_fee_cents + 100 WHERE id = :id",
        {"id": order.id}, "ck_orders_total_is_sum",
    )


def test_negative_amounts_check(db: Session) -> None:
    order = make_order(db)
    assert_check_fails(
        db,
        "UPDATE orders SET subtotal_cents = -100, total_cents = -100 + delivery_fee_cents"
        " WHERE id = :id",
        {"id": order.id}, "ck_orders_subtotal_non_negative",
    )
    assert_check_fails(
        db,
        "UPDATE orders SET delivery_fee_cents = -1, total_cents = subtotal_cents - 1 WHERE id = :id",
        {"id": order.id}, "ck_orders_delivery_fee_non_negative",
    )


@pytest.mark.parametrize("phone", ["044123456", "+383 44 123 456", "+3834412345", "+38344123456x"])
def test_phone_must_be_normalised(db: Session, phone: str) -> None:
    order = make_order(db)
    assert_check_fails(
        db, "UPDATE orders SET phone = :v WHERE id = :id", {"v": phone, "id": order.id},
        "ck_orders_phone_normalised",
    )


@pytest.mark.parametrize("number", ["VPD-26-000001", "VPD-2026-12345", "ABC-2026-000001"])
def test_order_number_format_check(db: Session, number: str) -> None:
    order = make_order(db)
    assert_check_fails(
        db, "UPDATE orders SET order_number = :v WHERE id = :id", {"v": number, "id": order.id},
        "ck_orders_order_number_format",
    )


def test_order_number_unique(db: Session) -> None:
    a = make_order(db)
    b = make_order(db)
    with pytest.raises(IntegrityError, match="uq_orders_order_number"):
        with db.begin_nested():
            db.execute(
                text("UPDATE orders SET order_number = :v WHERE id = :id"),
                {"v": a.order_number, "id": b.id},
            )


# --- order_items CHECKs -------------------------------------------------------------------------


@pytest.mark.parametrize("qty", [0, 11, -1])
def test_quantity_range_check(db: Session, qty: int) -> None:
    order = make_order(db)
    item_id = db.execute(select(OrderItem.id).where(OrderItem.order_id == order.id)).scalar_one()
    # Keep the line total consistent so only the quantity CHECK can fail.
    assert_check_fails(
        db,
        "UPDATE order_items SET quantity = :q, line_total_cents = unit_price_cents * :q"
        " WHERE id = :id",
        {"q": qty, "id": item_id}, "ck_order_items_quantity_range",
    )


@pytest.mark.parametrize("qty", [1, 10])
def test_quantity_bounds_allowed(db: Session, qty: int) -> None:
    product = make_product(db, price_cents=500)
    order = make_order(db, items=[(product, qty)])
    assert order.items[0].line_total_cents == 500 * qty


def test_line_total_identity_check(db: Session) -> None:
    order = make_order(db)
    item_id = db.execute(select(OrderItem.id).where(OrderItem.order_id == order.id)).scalar_one()
    assert_check_fails(
        db, "UPDATE order_items SET line_total_cents = line_total_cents + 1 WHERE id = :id",
        {"id": item_id}, "ck_order_items_line_total_is_product",
    )


def test_unit_price_positive_check(db: Session) -> None:
    order = make_order(db)
    item_id = db.execute(select(OrderItem.id).where(OrderItem.order_id == order.id)).scalar_one()
    assert_check_fails(
        db, "UPDATE order_items SET unit_price_cents = 0, line_total_cents = 0 WHERE id = :id",
        {"id": item_id}, "ck_order_items_unit_price_positive",
    )


# --- order_status_history CHECKs ----------------------------------------------------------------


def test_history_status_checks(db: Session) -> None:
    order = make_order(db)
    sql = (
        "INSERT INTO order_status_history (order_id, from_status, to_status)"
        " VALUES (:id, :f, :t)"
    )
    assert_check_fails(
        db, sql, {"id": order.id, "f": "new", "t": "lost"},
        "ck_order_status_history_to_status_allowed",
    )
    assert_check_fails(
        db, sql, {"id": order.id, "f": "returned", "t": "cancelled"},
        "ck_order_status_history_from_status_allowed",
    )
    assert_check_fails(
        db, sql, {"id": order.id, "f": "new", "t": "new"},
        "ck_order_status_history_status_changes",
    )


# --- foreign keys -------------------------------------------------------------------------------


def test_deleting_product_keeps_order_item_snapshot(db: Session) -> None:
    product = make_product(db, name="Tavë qeramike", sku="SNAP-001", price_cents=2490)
    order = make_order(db, items=[(product, 2)])

    db.execute(delete(Product).where(Product.id == product.id))
    db.expire_all()

    item = db.execute(select(OrderItem).where(OrderItem.order_id == order.id)).scalar_one()
    assert item.product_id is None
    assert (item.product_name, item.sku, item.unit_price_cents, item.quantity) == (
        "Tavë qeramike", "SNAP-001", 2490, 2,
    )
    assert item.line_total_cents == 4980


def test_deleting_order_cascades_to_items_and_history(db: Session) -> None:
    order = make_order(db, items=[(make_product(db), 1), (make_product(db), 2)])
    db.add(OrderStatusHistory(order_id=order.id, from_status="new", to_status="confirmed"))
    db.flush()
    order_id = order.id

    db.execute(delete(Order).where(Order.id == order_id))

    items = db.execute(
        select(func.count()).select_from(OrderItem).where(OrderItem.order_id == order_id)
    ).scalar_one()
    history = db.execute(
        select(func.count())
        .select_from(OrderStatusHistory)
        .where(OrderStatusHistory.order_id == order_id)
    ).scalar_one()
    assert (items, history) == (0, 0)
