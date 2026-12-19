"""POST /orders (docs/api-contract.md v1.10, "Commerce"). The transaction lives in
`app.services.orders.create_order`; this router validates, rate-limits and handles the honeypot.

Order of checks (every 422 comes before the rate limit, so a 422 never counts):
1. body + `Idempotency-Key` validation (422, FastAPI, before any of this runs);
2. city in `delivery_cities` (422);
3. rate limit (429; honeypot hits and 409s count);
4. honeypot: the read-only quote decides, exactly like the real path would: any line not
   orderable (unknown, inactive, hidden category, not enough stock) -> the same 409
   `out_of_stock` with the same `extra.product_ids`; otherwise a fake 201. No locks, no writes,
   no key stored, no email;
5. the order transaction.
A 422/429/409/honeypot stores no key, so the key can be reused.

Emails (task 2.4): only after the order has committed and only when it was created (not on an
idempotent replay, the honeypot, a 409 or a 422), `schedule_order_emails` renders them from the
committed order and adds one BackgroundTask. It never raises, so it can't change the 201.
"""

import logging
import secrets
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Request
from fastapi.exceptions import RequestValidationError
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.errors import ApiError
from app.core.ratelimit import SlidingWindowLimiter, client_ip, get_order_limiter, ip_hash
from app.schemas.order import UUID_V4_PATTERN, OrderCreated, OrderIn, parse_idempotency_key
from app.services.catalog import get_now, get_public_settings
from app.services.email import schedule_order_emails
from app.services.orders import (
    NewOrder,
    create_order,
    order_year,
    out_of_stock_error,
    request_hash,
)
from app.services.pricing import quote

log = logging.getLogger(__name__)

router = APIRouter(tags=["commerce"])

RATE_LIMITED_DETAIL = "Shumë tentime. Provoni përsëri pas një minute."

ERRORS = {
    409: {"description": "`out_of_stock` (`extra.product_ids`) or `idempotency_conflict`"},
    429: {"description": "`rate_limited`, with `Retry-After`"},
}


def fake_order_number(now: datetime) -> str:
    """Honeypot: looks like a real number (same Belgrade year), never taken from the sequence."""
    return f"VPD-{order_year(now):04d}-{secrets.randbelow(1_000_000):06d}"


@router.post("/orders", status_code=201, response_model=OrderCreated, responses=ERRORS)
def place_order(
    body: OrderIn,
    request: Request,
    background_tasks: BackgroundTasks,
    idempotency_key: Annotated[
        str, Header(alias="Idempotency-Key", pattern=UUID_V4_PATTERN, max_length=36)
    ],
    db: Annotated[Session, Depends(get_db)],
    now: Annotated[datetime, Depends(get_now)],
    limiter: Annotated[SlidingWindowLimiter, Depends(get_order_limiter)],
) -> OrderCreated:
    settings = get_public_settings(db)
    if body.city not in settings.delivery_cities:
        raise RequestValidationError(
            [{
                "type": "value_error", "loc": ("body", "city"),
                "msg": "Value error, Qyteti nuk është në listën e dërgesave.", "input": body.city,
            }]
        )  # fmt: skip

    ip = client_ip(request)
    hashed_ip = ip_hash(ip)
    limit = limiter.hit(ip)
    if not limit.allowed:
        raise ApiError(429, "rate_limited", RATE_LIMITED_DETAIL, retry_after=limit.retry_after)

    if body.is_honeypot:
        pricing = quote(db, body.pairs(), now, settings, with_images=False).pricing
        log.info("Honeypot order ignored (ip_hash=%s)", hashed_ip)
        if pricing.problem_product_ids:
            raise out_of_stock_error(pricing.problem_product_ids)
        return OrderCreated(order_number=fake_order_number(now), total_cents=pricing.total_cents)

    new = NewOrder(
        data=body,
        idempotency_key=parse_idempotency_key(idempotency_key),
        request_hash=request_hash(body),
        ip_hash=hashed_ip,
    )
    created, is_new = create_order(db, new, settings, now)
    if is_new:
        schedule_order_emails(background_tasks, db, created.order_number, settings.phone)
    return created
