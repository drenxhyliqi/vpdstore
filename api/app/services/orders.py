"""Order creation (one transaction, idempotent) and the status transition service.

`create_order` (contract v1.7, "Idempotency"), all in one transaction on the request's session:
1. `pg_advisory_xact_lock(<64-bit hash of the key>)`: requests with one key run one at a time.
2. Order with this key exists: same `request_hash` -> its original `{order_number, total_cents}`,
   nothing else happens; other hash -> 409 `idempotency_conflict`.
3. `SELECT … FOR UPDATE` on the products, **ordered by id** (no deadlocks between carts), re-check
   active + visible category + stock. Any shortfall -> rollback, 409 `out_of_stock` with the ids.
4. Reprice from the locked rows (`app.services.pricing.price_lines`), decrement stock, take
   `nextval('order_number_seq')`, insert order + snapshot items + first history row, commit.
   The year in the order number is the creation year in Europe/Belgrade (`order_year`), so an
   order placed on 1 January 00:30 local time is numbered in the new year.
Requests that create no order store nothing, so the same key can be used again after a fix.
A unique violation on the key (impossible under the lock, defended anyway) re-reads and applies 2.

`change_status` is the only way an order's status changes; admin endpoints call it.
"""

import hashlib
import json
import logging
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ApiError, not_found
from app.models import Product
from app.models.order import (
    ORDER_NUMBER_SEQ,
    ORDER_STATUSES,
    Order,
    OrderItem,
    OrderStatusHistory,
    format_order_number,
)
from app.schemas.catalog import PublicSettings
from app.schemas.order import OrderCreated, OrderIn
from app.services.catalog import load_category_index
from app.services.pricing import price_lines

log = logging.getLogger(__name__)

OUT_OF_STOCK_DETAIL = "Disa produkte nuk janë më në stok. Kontrolloni shportën."
IDEMPOTENCY_CONFLICT_DETAIL = (
    "Kjo porosi është dërguar tashmë me të dhëna të tjera. "
    "Nëse mendoni se porosia u regjistrua, na telefononi."
)
INVALID_TRANSITION_DETAIL = "Ky ndryshim i statusit nuk lejohet."

IDEMPOTENCY_CONSTRAINT = "uq_orders_idempotency_key"

# The shop's local time (Kosovo). Needs the IANA tz database: the system one (Debian's `tzdata`
# package, present in python:3.12-slim) or the `tzdata` wheel. Loaded at import, so a missing
# database fails at startup, not on the first order.
ORDER_TIMEZONE = ZoneInfo("Europe/Belgrade")


def order_year(now: datetime) -> int:
    """The year of `now` in Europe/Belgrade. A naive `now` is taken as UTC."""
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    return now.astimezone(ORDER_TIMEZONE).year


def out_of_stock_error(product_ids: Sequence[int]) -> ApiError:
    """The one 409 `out_of_stock`, shared by the real order path and the honeypot."""
    return ApiError(
        409, "out_of_stock", OUT_OF_STOCK_DETAIL, extra={"product_ids": sorted(product_ids)}
    )


def request_hash(data: OrderIn) -> str:
    """SHA-256 hex of the canonical JSON of the normalised request (sorted keys, no honeypot)."""
    canonical = json.dumps(
        data.canonical(), sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def advisory_lock_id(key: uuid.UUID) -> int:
    """A signed 64-bit id for `pg_advisory_xact_lock`, namespaced so it can't collide by design
    with other advisory locks the app might take."""
    digest = hashlib.sha256(b"vpd:order-idempotency:" + key.bytes).digest()
    return int.from_bytes(digest[:8], "big", signed=True)


@dataclass(frozen=True)
class NewOrder:
    data: OrderIn
    idempotency_key: uuid.UUID
    request_hash: str
    ip_hash: str | None


def _replay(db: Session, order: NewOrder) -> OrderCreated | None:
    row = db.execute(
        select(Order.order_number, Order.total_cents, Order.request_hash).where(
            Order.idempotency_key == order.idempotency_key
        )
    ).first()
    if row is None:
        return None
    db.rollback()  # nothing to write; releases the advisory lock
    if row.request_hash != order.request_hash:
        raise ApiError(409, "idempotency_conflict", IDEMPOTENCY_CONFLICT_DETAIL)
    return OrderCreated(order_number=row.order_number, total_cents=row.total_cents)


def create_order(
    db: Session, order: NewOrder, settings: PublicSettings, now: datetime
) -> tuple[OrderCreated, bool]:
    """Returns `(body, created)`; `created` is False for an idempotent replay."""
    try:
        return _create_order(db, order, settings, now)
    except IntegrityError as exc:
        db.rollback()
        if IDEMPOTENCY_CONSTRAINT not in str(exc.orig):
            raise
        replay = _replay(db, order)
        if replay is None:  # pragma: no cover - the row that collided must exist
            raise
        return replay, False


def _create_order(
    db: Session, order: NewOrder, settings: PublicSettings, now: datetime
) -> tuple[OrderCreated, bool]:
    db.execute(select(func.pg_advisory_xact_lock(advisory_lock_id(order.idempotency_key))))
    replay = _replay(db, order)
    if replay is not None:
        return replay, False

    items = order.data.pairs()
    ids = sorted(pid for pid, _ in items)
    locked = db.scalars(
        select(Product)
        .where(Product.id.in_(ids))
        .order_by(Product.id)
        .with_for_update(of=Product)
        .execution_options(populate_existing=True)
    ).all()
    products = {p.id: p for p in locked}
    index = load_category_index(db)
    pricing = price_lines(items, products, index.visible_ids, settings, now)
    if pricing.problem_product_ids:
        db.rollback()
        raise out_of_stock_error(pricing.problem_product_ids)

    order_items = []
    for line in pricing.lines:
        product = line.product
        assert product is not None and line.quantity == line.requested_qty
        product.stock_qty -= line.quantity
        order_items.append(
            OrderItem(
                product_id=product.id,
                product_name=product.name,
                sku=product.sku,
                unit_price_cents=line.unit_price_cents,
                quantity=line.quantity,
                line_total_cents=line.line_total_cents,
            )
        )

    seq = db.execute(select(ORDER_NUMBER_SEQ.next_value())).scalar_one()
    data = order.data
    row = Order(
        order_number=format_order_number(order_year(now), seq),
        status="new",
        customer_name=data.full_name,
        phone=data.phone,
        email=data.email,
        city=data.city,
        address=data.address,
        note=data.note,
        subtotal_cents=pricing.subtotal_cents,
        delivery_fee_cents=pricing.delivery_fee_cents,
        total_cents=pricing.total_cents,
        payment_method="cod",
        ip_hash=order.ip_hash,
        idempotency_key=order.idempotency_key,
        request_hash=order.request_hash,
        items=order_items,
        history=[OrderStatusHistory(from_status=None, to_status="new")],
    )
    db.add(row)
    db.commit()
    log.info("Order %s created (%d lines, %d cents)", row.order_number, len(order_items), row.total_cents)
    return OrderCreated(order_number=row.order_number, total_cents=row.total_cents), True


# --- Status transitions ---------------------------------------------------------------------------

ALLOWED_TRANSITIONS: dict[str, frozenset[str]] = {
    "new": frozenset({"confirmed", "cancelled"}),
    "confirmed": frozenset({"shipped", "cancelled"}),
    "shipped": frozenset({"delivered", "cancelled"}),
    "delivered": frozenset(),
    "cancelled": frozenset(),
}
assert set(ALLOWED_TRANSITIONS) == set(ORDER_STATUSES)


def change_status(
    db: Session, order_id: int, to_status: str, admin_id: int | None, note: str | None = None
) -> Order:
    """Moves an order to `to_status` in one transaction and commits.

    Locks the order row, then (for cancel/deliver) its products in id order. `cancelled` puts the
    quantities back into stock; `delivered` adds them to `sold_count`. Both are terminal, so a
    cancel restocks exactly once. Raises 404 `not_found` or 409 `invalid_status_transition`
    (`extra.from` / `extra.to`). Items whose product was deleted are skipped.
    """
    order = db.scalars(
        select(Order)
        .where(Order.id == order_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one_or_none()
    if order is None:
        db.rollback()
        raise not_found("Porosia nuk u gjet.")
    from_status = order.status
    if to_status not in ALLOWED_TRANSITIONS.get(from_status, frozenset()):
        db.rollback()
        raise ApiError(
            409, "invalid_status_transition", INVALID_TRANSITION_DETAIL,
            extra={"from": from_status, "to": to_status},
        )  # fmt: skip

    if to_status in ("cancelled", "delivered"):
        lines = db.execute(
            select(OrderItem.product_id, OrderItem.quantity).where(
                OrderItem.order_id == order.id, OrderItem.product_id.is_not(None)
            )
        ).all()
        qty_by_product: dict[int, int] = {}
        for product_id, quantity in lines:
            qty_by_product[product_id] = qty_by_product.get(product_id, 0) + quantity
        if qty_by_product:
            products = db.scalars(
                select(Product)
                .where(Product.id.in_(sorted(qty_by_product)))
                .order_by(Product.id)
                .with_for_update()
                .execution_options(populate_existing=True)
            ).all()
            for product in products:
                if to_status == "cancelled":
                    product.stock_qty += qty_by_product[product.id]
                else:
                    product.sold_count += qty_by_product[product.id]

    order.status = to_status
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=from_status,
            to_status=to_status,
            changed_by_admin_id=admin_id,
            note=note,
        )
    )
    db.commit()
    return order
