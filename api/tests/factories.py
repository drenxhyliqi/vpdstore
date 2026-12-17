"""Test data helpers shared by all agents' tests. Each helper adds, flushes and returns the row.

Unique slugs/SKUs are generated when not given. Use with the `db` fixture from conftest.py:

    cat = make_category(db, name="Kuzhina")
    p = make_product(db, category=cat, price_cents=3990, sale_price_cents=2990, images=2)
"""

import itertools
from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from app.models import Banner, Category, Product, ProductImage, Setting

_seq = itertools.count(1)


def _n() -> int:
    return next(_seq)


def make_category(
    db: Session,
    *,
    name: str | None = None,
    slug: str | None = None,
    parent: Category | None = None,
    is_active: bool = True,
    sort_order: int = 0,
    icon: str | None = None,
    blurb: str | None = None,
    image_url: str | None = None,
) -> Category:
    n = _n()
    category = Category(
        name=name or f"Kategoria {n}",
        slug=slug or f"kategoria-{n}",
        parent_id=parent.id if parent else None,
        is_active=is_active,
        sort_order=sort_order,
        icon=icon,
        blurb=blurb,
        image_url=image_url,
    )
    db.add(category)
    db.flush()
    return category


def make_product(
    db: Session,
    *,
    category: Category | None = None,
    name: str | None = None,
    slug: str | None = None,
    sku: str | None = None,
    price_cents: int = 1000,
    sale_price_cents: int | None = None,
    sale_starts_at: datetime | None = None,
    sale_ends_at: datetime | None = None,
    stock_qty: int = 10,
    is_active: bool = True,
    sold_count: int = 0,
    brand: str | None = None,
    created_at: datetime | None = None,
    images: int | list[str] = 0,
    **extra: Any,
) -> Product:
    """`images`: a count (generates URLs) or explicit URLs, stored in that sort order."""
    n = _n()
    product = Product(
        category_id=(category or make_category(db)).id,
        name=name or f"Produkt {n}",
        slug=slug or f"produkt-{n}",
        sku=sku or f"TEST-{n:05d}",
        price_cents=price_cents,
        sale_price_cents=sale_price_cents,
        sale_starts_at=sale_starts_at,
        sale_ends_at=sale_ends_at,
        stock_qty=stock_qty,
        is_active=is_active,
        sold_count=sold_count,
        brand=brand,
        **extra,
    )
    if created_at is not None:
        product.created_at = created_at
    db.add(product)
    db.flush()
    urls = images if isinstance(images, list) else [f"/test/{product.slug}-{i}.webp" for i in range(images)]
    for i, url in enumerate(urls):
        db.add(ProductImage(product_id=product.id, url=url, alt=f"{product.name} {i + 1}", sort_order=i))
    if urls:
        db.flush()
    return product


def make_banner(
    db: Session,
    *,
    layout: str = "scene",
    title: str | None = None,
    image_url: str | None = "/hero/test-1493.webp",
    sort_order: int = 0,
    is_active: bool = True,
    starts_at: datetime | None = None,
    ends_at: datetime | None = None,
    **extra: Any,
) -> Banner:
    banner = Banner(
        layout=layout,
        title=title or f"Baner {_n()}",
        image_url=None if layout == "promo" else image_url,
        sort_order=sort_order,
        is_active=is_active,
        starts_at=starts_at,
        ends_at=ends_at,
        **extra,
    )
    db.add(banner)
    db.flush()
    return banner


def set_setting(db: Session, key: str, value: Any) -> Setting:
    setting = db.get(Setting, key)
    if setting is None:
        setting = Setting(key=key, value=value)
        db.add(setting)
    else:
        setting.value = value
    db.flush()
    return setting
