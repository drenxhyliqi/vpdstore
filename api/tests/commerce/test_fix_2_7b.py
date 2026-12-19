"""Fix batch 2.7b (docs/reviews/2026-12-17-wave2.md W2-M1, M2, M6; contract v1.10).

- W2-M1: every 422 (including the city) is decided before the rate limit.
- W2-M2: the honeypot answers like the real path for the same items (201 or the same 409).
- W2-M6: at most 3 customer emails per recipient address per 24 h (orders and status emails).
- The order-number year is the creation year in Europe/Belgrade.
"""

import logging
import re
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import BackgroundTasks
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.ratelimit import SlidingWindowLimiter, email_hash
from app.models import Product
from app.models.order import Order
from app.services.email import CUSTOMER_EMAIL_CAP, schedule_status_email
from app.services.orders import order_year
from tests.commerce.conftest import Outbox, order_body, post_order
from tests.factories import make_category, make_product

STORE = "dyqani@vpd.test"


def count_orders(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(Order)) or 0


# --- W2-M1: 422s never count -----------------------------------------------------------------------


def test_city_and_phone_422_do_not_count_toward_the_limit(
    client: TestClient, db: Session, use_limiter: Callable[[SlidingWindowLimiter], None]
) -> None:
    use_limiter(SlidingWindowLimiter(1, 60))
    p = make_product(db, stock_qty=5)
    db.commit()
    for _ in range(3):
        assert post_order(client, order_body([(p.id, 1)], city="Atlantis")).status_code == 422
        assert post_order(client, order_body([(p.id, 1)], phone="123")).status_code == 422
    assert post_order(client, order_body([(p.id, 1)])).status_code == 201
    assert post_order(client, order_body([(p.id, 1)])).status_code == 429
    # Over the limit, a bad city is still a 422, not a 429.
    assert post_order(client, order_body([(p.id, 1)], city="Atlantis")).status_code == 422


# --- W2-M2: the honeypot mirrors the real answer ---------------------------------------------------


def _scenario(db: Session, name: str) -> list[tuple[int, int]]:
    ok = make_product(db, price_cents=1000, stock_qty=5)
    if name == "orderable":
        other = make_product(db, price_cents=250, stock_qty=1)
        return [(ok.id, 2), (other.id, 1)]
    if name == "unknown":
        return [(ok.id, 1), (999_999, 1)]
    if name == "inactive":
        return [(ok.id, 1), (make_product(db, is_active=False).id, 1)]
    if name == "hidden_category":
        hidden = make_category(db, is_active=False)
        return [(make_product(db, category=hidden, stock_qty=5).id, 1), (ok.id, 1)]
    if name == "insufficient_stock":
        low = make_product(db, stock_qty=1)
        return [(low.id, 2), (ok.id, 1)]
    if name == "sold_out":
        return [(make_product(db, stock_qty=0).id, 1)]
    raise AssertionError(name)


def _shape(response: Any) -> tuple[int, Any]:
    body = response.json()
    if response.status_code == 201:
        return 201, body["total_cents"]
    return response.status_code, (body["code"], body["detail"], body.get("extra"))


@pytest.mark.parametrize(
    "scenario",
    ["orderable", "unknown", "inactive", "hidden_category", "insufficient_stock", "sold_out"],
)
def test_honeypot_answers_like_the_real_path(client: TestClient, db: Session, scenario: str) -> None:
    items = _scenario(db, scenario)
    db.commit()
    stock_before = {pid: db.scalar(select(Product.stock_qty).where(Product.id == pid)) for pid, _ in items}

    trap = post_order(client, order_body(items, website="http://spam.example"))
    assert count_orders(db) == 0
    db.expire_all()
    assert {pid: db.scalar(select(Product.stock_qty).where(Product.id == pid)) for pid, _ in items} == stock_before

    real = post_order(client, order_body(items))
    assert _shape(trap) == _shape(real)
    if scenario == "orderable":
        assert trap.status_code == 201
        assert re.fullmatch(r"VPD-\d{4}-\d{6}", trap.json()["order_number"])
        assert count_orders(db) == 1
    else:
        assert trap.status_code == 409 and trap.json()["code"] == "out_of_stock"
        assert count_orders(db) == 0


def test_honeypot_409_counts_toward_the_limit_and_sends_nothing(
    client: TestClient,
    db: Session,
    use_limiter: Callable[[SlidingWindowLimiter], None],
    outbox: Outbox,
) -> None:
    outbox.enable()
    use_limiter(SlidingWindowLimiter(2, 60))
    p = make_product(db, stock_qty=0)
    db.commit()
    for _ in range(2):
        r = post_order(client, order_body([(p.id, 1)], website="x", email="bot@example.com"))
        assert r.status_code == 409 and r.json()["extra"] == {"product_ids": [p.id]}
    assert post_order(client, order_body([(p.id, 1)])).status_code == 429
    assert outbox.requests == []


# --- W2-M6: per-recipient customer email cap -------------------------------------------------------


def test_customer_emails_capped_per_address_store_alert_still_sent(
    client: TestClient, db: Session, outbox: Outbox, caplog: pytest.LogCaptureFixture
) -> None:
    outbox.enable()
    p = make_product(db, stock_qty=50)
    db.commit()
    numbers = []
    caplog.set_level(logging.INFO, logger="app.services.email")
    for address in ["arta@example.com", "ARTA@example.com", "Arta@Example.COM", "arta@EXAMPLE.com"]:
        r = post_order(client, order_body([(p.id, 1)], email=address))
        assert r.status_code == 201  # the order is never refused because of the cap
        numbers.append(r.json()["order_number"])
    assert count_orders(db) == 4
    recipients = outbox.recipients()
    assert recipients.count(STORE) == 4
    assert recipients.count("arta@example.com") == CUSTOMER_EMAIL_CAP == 3

    skipped = [rec.getMessage() for rec in caplog.records if "recipient cap" in rec.getMessage()]
    assert skipped == [f"Customer email order_received for {numbers[3]} skipped: recipient cap reached"]
    assert all("arta" not in rec.getMessage().lower() for rec in caplog.records)

    # Another address has its own budget.
    assert post_order(client, order_body([(p.id, 1)], email="besa@example.com")).status_code == 201
    assert outbox.recipients().count("besa@example.com") == 1


def test_cap_keeps_no_plain_address(
    client: TestClient, db: Session, outbox: Outbox, email_cap: SlidingWindowLimiter
) -> None:
    outbox.enable()
    p = make_product(db, stock_qty=5)
    db.commit()
    assert post_order(client, order_body([(p.id, 1)], email="arta@example.com")).status_code == 201
    keys = list(email_cap._hits)
    assert keys == [email_hash("arta@example.com")] == [email_hash("  ARTA@example.com ")]
    assert re.fullmatch(r"[0-9a-f]{64}", keys[0])


def test_status_emails_share_the_cap(
    client: TestClient, db: Session, outbox: Outbox, caplog: pytest.LogCaptureFixture
) -> None:
    outbox.enable()
    p = make_product(db, stock_qty=50)
    db.commit()
    number = post_order(client, order_body([(p.id, 1)], email="arta@example.com")).json()["order_number"]
    order_id = db.scalar(select(Order.id).where(Order.order_number == number))
    assert order_id is not None

    caplog.set_level(logging.INFO, logger="app.services.email")
    tasks = BackgroundTasks()
    for status in ("confirmed", "shipped", "cancelled"):  # 1 order email used; 2 left
        schedule_status_email(tasks, db, order_id, status)
    assert len(tasks.tasks) == 2
    assert any(
        rec.getMessage() == f"Customer email status_cancelled for {number} skipped: recipient cap reached"
        for rec in caplog.records
    )
    # The store alert for the next order still goes out; the customer copy does not.
    outbox.requests.clear()
    assert post_order(client, order_body([(p.id, 1)], email="arta@example.com")).status_code == 201
    assert outbox.recipients() == [STORE]


def test_cap_not_used_when_emails_are_disabled(
    client: TestClient, db: Session, email_cap: SlidingWindowLimiter
) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    assert post_order(client, order_body([(p.id, 1)], email="arta@example.com")).status_code == 201
    assert len(email_cap) == 0


# --- order year in Europe/Belgrade -----------------------------------------------------------------


@pytest.mark.parametrize(
    ("moment", "year"),
    [
        (datetime(2026, 12, 31, 23, 30, tzinfo=UTC), 2027),  # 00:30 CET on 1 January
        (datetime(2026, 12, 31, 22, 59, tzinfo=UTC), 2026),  # 23:59 CET
        (datetime(2027, 6, 30, 22, 30, tzinfo=UTC), 2027),  # 00:30 CEST (summer time)
        (datetime(2026, 12, 31, 23, 30), 2027),  # naive = UTC
    ],
)
def test_order_year(moment: datetime, year: int) -> None:
    assert order_year(moment) == year


@pytest.mark.parametrize(
    ("moment", "year"),
    [
        (datetime(2026, 12, 31, 23, 30, tzinfo=UTC), "2027"),
        (datetime(2027, 6, 30, 22, 30, tzinfo=UTC), "2027"),
    ],
)
def test_order_number_and_honeypot_number_use_the_belgrade_year(
    client: TestClient, db: Session, pin_now: Callable[[datetime], None], moment: datetime, year: str
) -> None:
    pin_now(moment)
    p = make_product(db, stock_qty=5)
    db.commit()
    real = post_order(client, order_body([(p.id, 1)]))
    trap = post_order(client, order_body([(p.id, 1)], website="x"))
    assert real.status_code == trap.status_code == 201
    assert re.fullmatch(rf"VPD-{year}-\d{{6}}", real.json()["order_number"])
    assert re.fullmatch(rf"VPD-{year}-\d{{6}}", trap.json()["order_number"])
