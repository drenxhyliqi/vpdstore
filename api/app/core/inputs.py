"""Shared input limits for public endpoints (docs/api-contract.md v1.7, "Input limits").

Anything a client sends that Postgres would refuse (NUL bytes, numbers beyond int4) must be stopped
here as a 422 or 404, never reach the database and turn into a 500.

    q: Annotated[str | None, text_query(200)] = None
    min_price: Annotated[int | None, price_query()] = None
    if not is_valid_slug(slug): raise not_found(...)   # a malformed {slug} is a 404, before any query

Slug rules also feed the Pydantic input type `SlugStr` (app.schemas.catalog) and the DB CHECK
`slug_format` on products/categories (migration 0004).
"""

import re
from typing import Any

from fastapi import Query

# No C0 control characters (incl. NUL, tab, newline), DEL, or C1 control characters.
SAFE_TEXT_PATTERN = r"^[^\x00-\x1f\x7f-\x9f]*$"

SLUG_PATTERN = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
# The same rule in Postgres regex syntax (no non-capturing groups needed), used by the CHECKs.
SLUG_SQL_PATTERN = "^[a-z0-9]+(-[a-z0-9]+)*$"
SLUG_MAX_LENGTH = 220  # products (column String(220))
CATEGORY_SLUG_MAX_LENGTH = 140  # categories (column String(140))
_SLUG_RE = re.compile(SLUG_PATTERN)

PRICE_MAX_CENTS = 100_000_000  # 1 000 000 €
PAGE_MAX = 10_000


def text_query(max_length: int, **kwargs: Any) -> Any:
    """A text query parameter: at most `max_length` characters, no control characters (422)."""
    return Query(max_length=max_length, pattern=SAFE_TEXT_PATTERN, **kwargs)


def price_query(**kwargs: Any) -> Any:
    """An integer amount in cents, 0 … 100 000 000 (422 outside)."""
    return Query(ge=0, le=PRICE_MAX_CENTS, **kwargs)


def page_query(**kwargs: Any) -> Any:
    return Query(ge=1, le=PAGE_MAX, **kwargs)


def is_valid_slug(value: str, max_length: int = SLUG_MAX_LENGTH) -> bool:
    """Product slugs by default; pass `CATEGORY_SLUG_MAX_LENGTH` for a category slug."""
    return len(value) <= max_length and _SLUG_RE.fullmatch(value) is not None

