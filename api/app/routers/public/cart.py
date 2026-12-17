"""POST /cart/quote: read-only repricing of a cart. Never locks or reserves stock.

It is a POST, so no `Cache-Control: public` is ever set (this router has no `public_cache`).
"""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.schemas.cart import QuoteIn, QuoteLineOut, QuoteOut
from app.services.catalog import get_now
from app.services.pricing import quote

router = APIRouter(tags=["commerce"])


@router.post("/cart/quote", response_model=QuoteOut)
def cart_quote(
    body: QuoteIn,
    db: Annotated[Session, Depends(get_db)],
    now: Annotated[datetime, Depends(get_now)],
) -> QuoteOut:
    result = quote(db, body.pairs(), now)
    p = result.pricing
    lines = [
        QuoteLineOut(
            product_id=line.product_id,
            # A product id that doesn't exist (deleted) has no name or slug: "" (issue "unavailable").
            slug=line.product.slug if line.product else "",
            name=line.product.name if line.product else "",
            image_url=result.image_urls.get(line.product_id),
            unit_price_cents=line.unit_price_cents,
            regular_price_cents=line.regular_price_cents,
            quantity=line.quantity,
            available_qty=line.available_qty,
            line_total_cents=line.line_total_cents,
            issue=line.issue,  # type: ignore[arg-type]
        )
        for line in p.lines
    ]
    return QuoteOut(
        lines=lines,
        subtotal_cents=p.subtotal_cents,
        delivery_fee_cents=p.delivery_fee_cents,
        total_cents=p.total_cents,
        free_delivery_threshold_cents=p.free_delivery_threshold_cents,
    )
