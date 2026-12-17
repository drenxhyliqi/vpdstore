"""The only place a cart is priced. `POST /cart/quote` and `POST /orders` both call `price_lines`.

Prices come from the product rows and settings only: the unit price is the sale price while the
sale is active at `now` (`app.services.catalog.current_sale_price`, the one sale rule), else
`price_cents`. Delivery: `delivery_fee_cents` from settings, 0 when the subtotal reaches
`free_delivery_threshold_cents`, and 0 for an empty (or fully unavailable) cart.

`price_lines` is pure: it gets the product rows (for orders: the rows locked `FOR UPDATE`), the
visible category ids and the settings, and does no I/O. `quote` loads those read-only and never
locks or reserves anything.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Product
from app.schemas.catalog import PublicSettings
from app.services.catalog import (
    current_sale_price,
    get_public_settings,
    load_card_images,
    load_category_index,
)


@dataclass(frozen=True)
class PricedLine:
    product_id: int
    product: Product | None  # None: no such product
    requested_qty: int
    quantity: int  # what can be bought now: clamped to stock, 0 when unavailable
    available_qty: int
    unit_price_cents: int
    regular_price_cents: int
    line_total_cents: int
    issue: str | None  # None, "unavailable", "insufficient_stock"


@dataclass(frozen=True)
class Pricing:
    lines: list[PricedLine]
    subtotal_cents: int
    delivery_fee_cents: int
    total_cents: int
    free_delivery_threshold_cents: int

    @property
    def problem_product_ids(self) -> list[int]:
        return sorted(line.product_id for line in self.lines if line.issue is not None)


def is_sellable(product: Product | None, visible_category_ids: set[int]) -> bool:
    """Active and in a visible category (active, every ancestor active): what the shop shows."""
    return (
        product is not None
        and product.is_active
        and product.category_id in visible_category_ids
    )


def delivery_fee(subtotal_cents: int, settings: PublicSettings) -> int:
    if subtotal_cents <= 0 or subtotal_cents >= settings.free_delivery_threshold_cents:
        return 0
    return settings.delivery_fee_cents


def price_lines(
    items: Sequence[tuple[int, int]],
    products: Mapping[int, Product],
    visible_category_ids: set[int],
    settings: PublicSettings,
    now: datetime,
) -> Pricing:
    """Prices merged `(product_id, quantity)` pairs. No I/O."""
    lines: list[PricedLine] = []
    for product_id, requested in items:
        product = products.get(product_id)
        if not is_sellable(product, visible_category_ids):
            regular = product.price_cents if product is not None else 0
            unit = (current_sale_price(product, now) or regular) if product is not None else 0
            lines.append(
                PricedLine(product_id, product, requested, 0, 0, unit, regular, 0, "unavailable")
            )
            continue
        assert product is not None
        unit = current_sale_price(product, now) or product.price_cents
        available = max(product.stock_qty, 0)
        quantity = min(requested, available)
        issue = "insufficient_stock" if quantity < requested else None
        lines.append(
            PricedLine(
                product_id, product, requested, quantity, available, unit,
                product.price_cents, unit * quantity, issue,
            )  # fmt: skip
        )
    subtotal = sum(line.line_total_cents for line in lines)
    fee = delivery_fee(subtotal, settings)
    return Pricing(lines, subtotal, fee, subtotal + fee, settings.free_delivery_threshold_cents)


def load_products(db: Session, product_ids: Sequence[int]) -> dict[int, Product]:
    if not product_ids:
        return {}
    rows = db.scalars(select(Product).where(Product.id.in_(list(product_ids))))
    return {p.id: p for p in rows}


@dataclass(frozen=True)
class Quote:
    pricing: Pricing
    image_urls: dict[int, str | None]


def quote(
    db: Session,
    items: Sequence[tuple[int, int]],
    now: datetime,
    settings: PublicSettings | None = None,
    *,
    with_images: bool = True,
) -> Quote:
    """Read-only pricing for `/cart/quote` and the honeypot. 3–4 queries, whatever the cart size."""
    settings = settings or get_public_settings(db)
    products = load_products(db, [pid for pid, _ in items])
    index = load_category_index(db)
    pricing = price_lines(items, products, index.visible_ids, settings, now)
    images: dict[int, str | None] = {}
    if with_images and products:
        urls = load_card_images(db, products.keys())
        images = {pid: (urls[pid][0] if urls.get(pid) else None) for pid in products}
    return Quote(pricing, images)


def format_eur(cents: int) -> str:
    """The one money formatter on the server, identical to `formatPrice` in web/lib/format.ts:
    `999` -> `9,99 €`, `123450` -> `1.234,50 €` (dot thousands, comma decimals, space, € after)."""
    sign = "-" if cents < 0 else ""
    euros, rest = divmod(abs(int(cents)), 100)
    return f"{sign}{euros:,}".replace(",", ".") + f",{rest:02d} €"
