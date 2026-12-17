"""Migration 0004: slug format CHECKs (with a pre-check that never touches data) and lower(sku) index.

`test_upgrade_stops_on_existing_bad_slugs` commits real rows on the test database while it is at
0003, so it cleans up in `finally` and always leaves the database at head.
"""

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from tests.factories import make_category, make_product


@pytest.mark.parametrize("slug", ["Set-1", "set_1", "gotë-uji", "a--b", "-a", "a-", "a b"])
def test_check_rejects_bad_product_slug(db: Session, slug: str) -> None:
    cat = make_category(db)
    with pytest.raises(IntegrityError, match="ck_products_slug_format"), db.begin_nested():
        make_product(db, category=cat, slug=slug)


@pytest.mark.parametrize("slug", ["Kuzhina", "kujdes_personal", "shtëpia"])
def test_check_rejects_bad_category_slug(db: Session, slug: str) -> None:
    with pytest.raises(IntegrityError, match="ck_categories_slug_format"), db.begin_nested():
        make_category(db, slug=slug)


def test_check_accepts_good_slugs(db: Session) -> None:
    cat = make_category(db, slug="kujdes-personal")
    make_product(db, category=cat, slug="blender-nexser-1-5-l")
    make_product(db, category=cat, slug="a" * 220)


def test_sku_lower_index_exists(db: Session) -> None:
    indexdef = db.scalar(
        text("SELECT indexdef FROM pg_indexes WHERE indexname = 'ix_products_sku_lower'")
    )
    assert indexdef is not None and "lower((sku)::text)" in indexdef


def _state(conn) -> dict:
    return {
        "version": conn.scalar(text("SELECT version_num FROM alembic_version")),
        "checks": set(
            conn.scalars(
                text("SELECT conname FROM pg_constraint WHERE conname LIKE 'ck_%_slug_format'")
            )
        ),
        "sku_index": conn.scalar(
            text("SELECT count(*) FROM pg_indexes WHERE indexname = 'ix_products_sku_lower'")
        ),
    }


def test_upgrade_stops_on_existing_bad_slugs(engine: Engine, alembic_config: Config) -> None:
    command.downgrade(alembic_config, "0003")
    ids: dict[str, int] = {}
    try:
        with engine.begin() as conn:
            ids["category"] = conn.scalar(
                text("INSERT INTO categories (name, slug) VALUES ('Set', 'Set_1') RETURNING id")
            )
            ids["good_category"] = conn.scalar(
                text("INSERT INTO categories (name, slug) VALUES ('Mire', 'mire') RETURNING id")
            )
            ids["product"] = conn.scalar(
                text(
                    "INSERT INTO products (name, slug, sku, category_id, price_cents) "
                    "VALUES ('Gotë uji', 'gotë-uji', 'QA-MIG-0004', :c, 500) RETURNING id"
                ),
                {"c": ids["category"]},
            )

        with pytest.raises(Exception, match="Migration 0004 stopped") as excinfo:
            command.upgrade(alembic_config, "head")
        message = str(excinfo.value)
        assert f"products id={ids['product']} slug='gotë-uji'" in message
        assert f"categories id={ids['category']} slug='Set_1'" in message
        assert "slug='mire'" not in message

        with engine.connect() as conn:
            # Nothing was applied and nothing was rewritten.
            assert _state(conn) == {"version": "0003", "checks": set(), "sku_index": 0}
            rows = conn.execute(
                text("SELECT id, slug FROM categories WHERE id IN (:a, :b) ORDER BY id"),
                {"a": ids["category"], "b": ids["good_category"]},
            ).all()
            assert [tuple(r) for r in rows] == [(ids["category"], "Set_1"), (ids["good_category"], "mire")]
            assert conn.scalar(
                text("SELECT slug FROM products WHERE id = :id"), {"id": ids["product"]}
            ) == "gotë-uji"
    finally:
        with engine.begin() as conn:
            if "product" in ids:
                conn.execute(text("DELETE FROM products WHERE id = :id"), {"id": ids["product"]})
            conn.execute(
                text("DELETE FROM categories WHERE id = ANY(:ids)"),
                {"ids": [ids[k] for k in ("category", "good_category") if k in ids]},
            )
        command.upgrade(alembic_config, "head")

    with engine.connect() as conn:
        assert _state(conn) == {
            "version": ScriptDirectory.from_config(alembic_config).get_current_head(),
            "checks": {"ck_products_slug_format", "ck_categories_slug_format"},
            "sku_index": 1,
        }
