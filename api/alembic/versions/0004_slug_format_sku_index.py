"""Slug format CHECKs on products/categories; btree index on lower(sku).

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-17

- `ck_products_slug_format`, `ck_categories_slug_format`: `slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`
  (docs/api-contract.md v1.6). Slugs end up in URLs and cache tags (`product:<slug>`).
  Existing rows are checked first: if any slug does not match, the migration stops with a list of
  them and changes nothing. It never rewrites data; fix the slugs by hand, then upgrade again.
- `ix_products_sku_lower`: `lower(sku)`, the exact expression `/products?q=` compares
  (`lower(sku) = lower(:q)`). With it, the planner can BitmapOr the SKU branch with the name GIN
  index (`ix_products_name_search`) instead of scanning the table. Registered in
  `MANUAL_INDEXES` (alembic/env.py) because it is created by hand.
"""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

# Frozen copy of app.core.inputs.SLUG_SQL_PATTERN at the time of this migration.
SLUG_SQL_PATTERN = "^[a-z0-9]+(-[a-z0-9]+)*$"
SLUG_TABLES = ("products", "categories")


class InvalidSlugsError(RuntimeError):
    pass


def _check_existing_slugs() -> None:
    bind = op.get_bind()
    bad: list[str] = []
    for table in SLUG_TABLES:
        rows = bind.execute(
            sa.text(f"SELECT id, slug FROM {table} WHERE slug !~ :pattern ORDER BY id"),
            {"pattern": SLUG_SQL_PATTERN},
        ).all()
        bad.extend(f"  {table} id={row.id} slug={row.slug!r}" for row in rows)
    if bad:
        raise InvalidSlugsError(
            "Migration 0004 stopped, nothing was changed: these slugs do not match "
            f"{SLUG_SQL_PATTERN} (lowercase letters, digits and single hyphens). "
            "Fix them by hand, then run the upgrade again.\n" + "\n".join(bad)
        )


def upgrade() -> None:
    _check_existing_slugs()
    for table in SLUG_TABLES:
        op.create_check_constraint(
            op.f(f"ck_{table}_slug_format"), table, f"slug ~ '{SLUG_SQL_PATTERN}'"
        )
    op.execute("CREATE INDEX ix_products_sku_lower ON products (lower(sku))")


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_products_sku_lower")
    for table in reversed(SLUG_TABLES):
        op.drop_constraint(op.f(f"ck_{table}_slug_format"), table, type_="check")
