from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Banner, Category, Product
from app.services.catalog import DEFAULT_DELIVERY_CITIES, current_sale_price, sale_active_clause
from tests.factories import make_category, make_product, set_setting

NOW = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
S = timedelta(seconds=1)


# --- settings --------------------------------------------------------------------------------------


def test_settings_defaults_when_empty(client: TestClient) -> None:
    r = client.get("/api/v1/settings/public")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=60"
    assert r.json() == {
        "phone": "",
        "email": None,
        "address": "",
        "delivery_fee_cents": 200,
        "free_delivery_threshold_cents": 5000,
        "delivery_cities": DEFAULT_DELIVERY_CITIES,
        "delivery_time_text": None,
        "announcement": None,
        "socials": {"facebook": None, "instagram": None, "tiktok": None},
    }


def test_settings_from_rows_with_partial_socials_and_bad_values(db: Session, client: TestClient) -> None:
    set_setting(db, "phone", "+383 44 123 456")
    set_setting(db, "delivery_fee_cents", 300)
    set_setting(db, "delivery_cities", ["Prishtinë", "Malishevë"])
    set_setting(db, "announcement", "Dërgesa falas mbi 50 €")
    set_setting(db, "socials", {"instagram": "https://instagram.com/vpd"})
    set_setting(db, "free_delivery_threshold_cents", -5)  # invalid: falls back to the default
    set_setting(db, "unrelated_private_key", "secret")
    body = client.get("/api/v1/settings/public").json()
    assert body["phone"] == "+383 44 123 456"
    assert body["delivery_fee_cents"] == 300
    assert body["delivery_cities"] == ["Prishtinë", "Malishevë"]
    assert body["announcement"] == "Dërgesa falas mbi 50 €"
    assert body["socials"] == {"facebook": None, "instagram": "https://instagram.com/vpd", "tiktok": None}
    assert body["free_delivery_threshold_cents"] == 5000
    assert "unrelated_private_key" not in body


# --- the sale rule: Python and SQL agree -----------------------------------------------------------


@pytest.mark.parametrize(
    ("starts", "ends", "moment", "active"),
    [
        (None, None, NOW, True),
        (NOW, None, NOW - S, False),
        (NOW, None, NOW, True),
        (None, NOW, NOW - S, True),
        (None, NOW, NOW, False),
        (NOW - S, NOW + S, NOW, True),
    ],
)
def test_sale_rule_python_matches_sql(db: Session, starts, ends, moment, active) -> None:
    p = make_product(db, price_cents=2000, sale_price_cents=1000, sale_starts_at=starts, sale_ends_at=ends)
    in_sql = db.scalar(select(Product.id).where(Product.id == p.id, sale_active_clause(moment)))
    assert (in_sql is not None) is active
    assert (current_sale_price(p, moment) is not None) is active


def test_no_sale_price_is_never_on_sale(db: Session) -> None:
    p = make_product(db, price_cents=2000)
    assert current_sale_price(p, NOW) is None
    assert db.scalar(select(Product.id).where(Product.id == p.id, sale_active_clause(NOW))) is None


# --- database constraints --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "kwargs",
    [
        {"price_cents": 0},
        {"price_cents": 1000, "sale_price_cents": 1000},
        {"price_cents": 1000, "sale_price_cents": 0},
        {"stock_qty": -1},
        {"sold_count": -1},
        {"sale_starts_at": NOW, "sale_ends_at": NOW},
    ],
)
def test_product_check_constraints(db: Session, kwargs: dict) -> None:
    cat = make_category(db)
    with pytest.raises(IntegrityError), db.begin_nested():
        make_product(db, category=cat, **kwargs)


def test_banner_and_category_check_constraints(db: Session) -> None:
    with pytest.raises(IntegrityError), db.begin_nested():
        db.add(Banner(layout="scene", title="pa foto"))
        db.flush()
    with pytest.raises(IntegrityError), db.begin_nested():
        db.add(Banner(layout="promo", title="x", tone="blue"))
        db.flush()
    with pytest.raises(IntegrityError), db.begin_nested():
        db.add(Category(name="x", slug="x", icon="garage"))
        db.flush()
    db.add(Banner(layout="promo", title="ok", tone="ink"))
    db.flush()


def test_category_delete_restricted_while_products_exist(db: Session) -> None:
    cat = make_category(db)
    make_product(db, category=cat)
    with pytest.raises(IntegrityError), db.begin_nested():
        db.delete(cat)
        db.flush()
