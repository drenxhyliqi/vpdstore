"""`POST /cart/quote` shapes (docs/api-contract.md, "Commerce"). Also the cart lines of `POST /orders`.

Requests accept only `product_id` and `quantity` per line (`extra="forbid"`): a client-sent price
is a 422, never read. Lines are merged by `product_id` in first-seen order; a merged quantity above
10 is a 422 like any other quantity above 10.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

MAX_LINES = 50
MAX_QUANTITY = 10
INT4_MAX = 2_147_483_647

QuoteIssue = Literal["unavailable", "insufficient_stock", "price_changed"]


class CartLineIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # strict: no "2", 2.0 or true; int4 range so Postgres never sees an out-of-range id.
    product_id: Annotated[int, Field(strict=True, ge=1, le=INT4_MAX)]
    quantity: Annotated[int, Field(strict=True, ge=1, le=MAX_QUANTITY)]


def merge_lines(items: list[CartLineIn]) -> list[CartLineIn]:
    """Duplicate product ids summed, first-seen order. Raises ValueError above MAX_QUANTITY."""
    merged: dict[int, int] = {}
    for line in items:
        merged[line.product_id] = merged.get(line.product_id, 0) + line.quantity
    for product_id, quantity in merged.items():
        if quantity > MAX_QUANTITY:
            raise ValueError(
                f"product {product_id}: quantity {quantity} after merging exceeds {MAX_QUANTITY}"
            )
    return [CartLineIn(product_id=pid, quantity=qty) for pid, qty in merged.items()]


class CartIn(BaseModel):
    """Base for requests carrying cart lines (at most 50), merged after validation."""

    model_config = ConfigDict(extra="forbid")

    items: list[CartLineIn]

    @model_validator(mode="after")
    def _merge(self) -> "CartIn":
        self.items = merge_lines(self.items)
        return self

    def pairs(self) -> list[tuple[int, int]]:
        return [(line.product_id, line.quantity) for line in self.items]


class QuoteIn(CartIn):
    # An empty cart is a valid quote: everything 0, no delivery fee.
    items: Annotated[list[CartLineIn], Field(max_length=MAX_LINES)]


class QuoteLineOut(BaseModel):
    product_id: int
    slug: str
    name: str
    image_url: str | None
    unit_price_cents: int
    regular_price_cents: int
    quantity: int
    available_qty: int
    line_total_cents: int
    issue: QuoteIssue | None


class QuoteOut(BaseModel):
    lines: list[QuoteLineOut]
    subtotal_cents: int
    delivery_fee_cents: int
    total_cents: int
    free_delivery_threshold_cents: int
