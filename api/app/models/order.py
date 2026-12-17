"""Orders: Order, OrderItem, OrderStatusHistory and the order-number sequence.

Rules the commerce services rely on (task 2.3):
- Status codes are English lowercase in the DB; Albanian labels belong to the UI. The allowed
  transitions live in `app.services.orders`, not here; the CHECKs only guard the value set.
- Money is integer cents. `total_cents = subtotal_cents + delivery_fee_cents` and
  `line_total_cents = unit_price_cents * quantity` are enforced by the database.
- OrderItem snapshots `product_name`, `sku` and `unit_price_cents`; `product_id` becomes NULL if the
  product is ever deleted, so order history survives.
- Order numbers come from `ORDER_NUMBER_SEQ` (call `nextval` inside the order transaction) and are
  formatted with `format_order_number`. Never `max()+1`, never random.
- Idempotency (migration 0005, contract v1.7): `idempotency_key` is the client's `Idempotency-Key`
  (UUID v4, unique, kept for the life of the order); `request_hash` is the SHA-256 hex of the
  canonical request (`app.services.orders.request_hash`). Same key + same hash -> the original 201;
  same key + other hash -> 409 `idempotency_conflict`.
"""

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Sequence,
    String,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

ORDER_STATUSES = ("new", "confirmed", "shipped", "delivered", "cancelled")
PAYMENT_METHODS = ("cod",)

# One global sequence, NOT reset each year: the year in the order number is only the order's
# creation year, and uniqueness never depends on it. Resetting yearly would need a job at midnight
# on 1 January and could collide with orders created around that moment; a global counter cannot.
ORDER_NUMBER_SEQ = Sequence("order_number_seq", metadata=Base.metadata)


def format_order_number(year: int, seq: int) -> str:
    """`format_order_number(2026, 123)` -> `VPD-2026-000123`. Grows past 6 digits if ever needed."""
    return f"VPD-{year:04d}-{seq:06d}"


def _in(values: tuple[str, ...]) -> str:
    return "(" + ", ".join(f"'{v}'" for v in values) + ")"


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint(f"status IN {_in(ORDER_STATUSES)}", name="status_allowed"),
        CheckConstraint(f"payment_method IN {_in(PAYMENT_METHODS)}", name="payment_method_allowed"),
        CheckConstraint("subtotal_cents >= 0", name="subtotal_non_negative"),
        CheckConstraint("delivery_fee_cents >= 0", name="delivery_fee_non_negative"),
        CheckConstraint(
            "total_cents = subtotal_cents + delivery_fee_cents", name="total_is_sum"
        ),
        CheckConstraint(r"order_number ~ '^VPD-[0-9]{4}-[0-9]{6,}$'", name="order_number_format"),
        # Stored normalised: +383 followed by 8 digits (mobile 4X + 6, landline 2X/3X + 6).
        CheckConstraint(r"phone ~ '^\+383[0-9]{8}$'", name="phone_normalised"),
        CheckConstraint("request_hash ~ '^[0-9a-f]{64}$'", name="request_hash_hex"),
        # Admin list tabs: filter by status, newest first.
        Index("ix_orders_status_created", "status", text("created_at DESC")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    order_number: Mapped[str] = mapped_column(String(32), unique=True)
    status: Mapped[str] = mapped_column(String(16), default="new", server_default="new")
    customer_name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(20), index=True)
    email: Mapped[str | None] = mapped_column(String(254))
    city: Mapped[str] = mapped_column(String(80))
    address: Mapped[str] = mapped_column(String(300))
    note: Mapped[str | None] = mapped_column(String(1000))
    subtotal_cents: Mapped[int]
    delivery_fee_cents: Mapped[int]
    total_cents: Mapped[int]
    payment_method: Mapped[str] = mapped_column(String(8), default="cod", server_default="cod")
    # Salted SHA-256 hex of the client IP; the raw IP is never stored.
    ip_hash: Mapped[str | None] = mapped_column(String(64))
    idempotency_key: Mapped[uuid.UUID] = mapped_column(Uuid, unique=True)
    # Lower-case SHA-256 hex of the canonical request (CHECK request_hash_hex).
    request_hash: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    items: Mapped[list["OrderItem"]] = relationship(
        back_populates="order",
        order_by="OrderItem.id",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )
    history: Mapped[list["OrderStatusHistory"]] = relationship(
        back_populates="order",
        order_by="(OrderStatusHistory.created_at, OrderStatusHistory.id)",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )


class OrderItem(Base):
    __tablename__ = "order_items"
    __table_args__ = (
        CheckConstraint("quantity BETWEEN 1 AND 10", name="quantity_range"),
        CheckConstraint("unit_price_cents > 0", name="unit_price_positive"),
        CheckConstraint(
            "line_total_cents = unit_price_cents * quantity", name="line_total_is_product"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True
    )
    # Indexed so the ON DELETE SET NULL from products does not scan order_items.
    product_id: Mapped[int | None] = mapped_column(
        ForeignKey("products.id", ondelete="SET NULL"), index=True
    )
    # Snapshots taken at order time (sizes match products.name / products.sku).
    product_name: Mapped[str] = mapped_column(String(200))
    sku: Mapped[str] = mapped_column(String(64))
    unit_price_cents: Mapped[int]
    quantity: Mapped[int]
    line_total_cents: Mapped[int]

    order: Mapped[Order] = relationship(back_populates="items", lazy="raise")


class OrderStatusHistory(Base):
    __tablename__ = "order_status_history"
    __table_args__ = (
        CheckConstraint(
            f"from_status IS NULL OR from_status IN {_in(ORDER_STATUSES)}",
            name="from_status_allowed",
        ),
        CheckConstraint(f"to_status IN {_in(ORDER_STATUSES)}", name="to_status_allowed"),
        CheckConstraint("from_status IS DISTINCT FROM to_status", name="status_changes"),
        Index("ix_order_status_history_order_created", "order_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"))
    # NULL only on the first row (order created).
    from_status: Mapped[str | None] = mapped_column(String(16))
    to_status: Mapped[str] = mapped_column(String(16))
    # NULL = system/customer action. No FK yet: admin_users arrives in migration 0004 (admin agent),
    # which adds fk_order_status_history_changed_by_admin_id_admin_users ON DELETE SET NULL.
    changed_by_admin_id: Mapped[int | None] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    order: Mapped[Order] = relationship(back_populates="history", lazy="raise")
