"""Migration 0005: idempotency columns. Commits on the test database, always ends at head."""

import uuid

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from tests.factories import make_order


def _columns(conn) -> dict[str, tuple[str, str]]:
    rows = conn.execute(
        text(
            "SELECT column_name, data_type, is_nullable FROM information_schema.columns"
            " WHERE table_name = 'orders' AND column_name IN ('idempotency_key', 'request_hash')"
        )
    ).all()
    return {r[0]: (r[1], r[2]) for r in rows}


def test_down_and_up(engine: Engine, alembic_config: Config) -> None:
    try:
        command.downgrade(alembic_config, "0004")
        with engine.connect() as conn:
            assert _columns(conn) == {}
    finally:
        command.upgrade(alembic_config, "head")
    with engine.connect() as conn:
        assert _columns(conn) == {
            "idempotency_key": ("uuid", "NO"),
            "request_hash": ("character varying", "NO"),
        }


def test_upgrade_refuses_existing_orders(engine: Engine, alembic_config: Config) -> None:
    command.downgrade(alembic_config, "0004")
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO orders (order_number, customer_name, phone, city, address,"
                    " subtotal_cents, delivery_fee_cents, total_cents) VALUES ('VPD-2026-990001',"
                    " 'A', '+38344111222', 'Prishtinë', 'Rr. 1', 1000, 200, 1200)"
                )
            )
        with pytest.raises(Exception, match="expects an empty orders table"):
            command.upgrade(alembic_config, "head")
        with engine.connect() as conn:
            assert conn.scalar(text("SELECT version_num FROM alembic_version")) == "0004"
    finally:
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM orders WHERE order_number = 'VPD-2026-990001'"))
        command.upgrade(alembic_config, "head")


def test_key_is_unique(db: Session) -> None:
    key = uuid.uuid4()
    make_order(db, idempotency_key=key)
    with pytest.raises(IntegrityError, match="uq_orders_idempotency_key"), db.begin_nested():
        make_order(db, idempotency_key=key)


@pytest.mark.parametrize("value", ["A" * 64, "a" * 63, "g" * 64, ""])
def test_request_hash_must_be_lower_hex_64(db: Session, value: str) -> None:
    with pytest.raises(IntegrityError, match="ck_orders_request_hash_hex"), db.begin_nested():
        make_order(db, request_hash=value)
