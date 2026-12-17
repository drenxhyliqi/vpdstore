"""Order idempotency: orders.idempotency_key (UUID, unique) and orders.request_hash (SHA-256 hex).

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-17

Contract v1.7, "Idempotency": the `Idempotency-Key` of the request that created the order and a
SHA-256 of its canonical body are stored on the order, the key unique for the life of the order.

Both columns are NOT NULL. That is only correct for an empty `orders` table: an old order has no
key or hash that could be filled in honestly (a made-up hash would match nothing, a made-up key
would only look real). At the time of writing no database has orders yet, so the upgrade first
checks that `orders` is empty and otherwise stops with a clear message and changes nothing.
If orders ever exist before this runs, write a follow-up that backfills `gen_random_uuid()` keys
and a sentinel hash on purpose instead of relaxing this check.
"""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


class OrdersNotEmptyError(RuntimeError):
    pass


def upgrade() -> None:
    count = op.get_bind().scalar(sa.text("SELECT count(*) FROM orders"))
    if count:
        raise OrdersNotEmptyError(
            f"Migration 0005 expects an empty orders table (found {count} rows): existing orders "
            "have no Idempotency-Key or request hash. Nothing was changed."
        )
    op.add_column("orders", sa.Column("idempotency_key", sa.Uuid(), nullable=False))
    op.add_column("orders", sa.Column("request_hash", sa.String(length=64), nullable=False))
    op.create_unique_constraint(op.f("uq_orders_idempotency_key"), "orders", ["idempotency_key"])
    op.create_check_constraint(
        op.f("ck_orders_request_hash_hex"), "orders", "request_hash ~ '^[0-9a-f]{64}$'"
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_orders_request_hash_hex"), "orders", type_="check")
    op.drop_constraint(op.f("uq_orders_idempotency_key"), "orders", type_="unique")
    op.drop_column("orders", "request_hash")
    op.drop_column("orders", "idempotency_key")
