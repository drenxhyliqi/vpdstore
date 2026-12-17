"""`POST /orders` request/response (docs/api-contract.md, "Commerce"; the request is FROZEN).

The request takes exactly the frozen keys (`extra="forbid"`): any price-like field a client adds is
a 422, so nothing a browser says about money can ever be read. After validation:
- strings are trimmed; empty `email`/`note` become None; `email` is lower-cased;
- `phone` is normalised to `+383XXXXXXXX` (same acceptance rule as `PHONE_RE` in web/lib/checkout.ts);
- items are merged by product id (see `app.schemas.cart`).
`city` is checked against the settings' `delivery_cities` in the router (it needs the DB).
"""

import re
import uuid
from typing import Annotated

from pydantic import AfterValidator, BaseModel, Field, StringConstraints, field_validator

from app.schemas.cart import MAX_LINES, CartIn, CartLineIn

# No control characters at all (names, addresses, emails, cities).
_LINE_TEXT = r"^[^\x00-\x1f\x7f-\x9f]*$"
# The note is a textarea: tab, newline and carriage return are allowed, other controls are not.
_NOTE_TEXT = r"^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$"

# web/lib/checkout.ts: digitsOnly() strips these, then PHONE_RE.
_PHONE_STRIP = re.compile(r"[\s\-.()/]")
_PHONE_RE = re.compile(r"^(?:\+383|00383|0)(4[3-9][0-9]{6}|[23][0-9]{7})$")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

UUID_V4_PATTERN = r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$"


def normalise_phone(raw: str) -> str:
    """`"044 123-456"` -> `"+38344123456"`. Raises ValueError for anything checkout would refuse."""
    m = _PHONE_RE.fullmatch(_PHONE_STRIP.sub("", raw))
    if m is None:
        raise ValueError("Numri i telefonit nuk është i saktë.")
    return "+383" + m.group(1)


def _optional(value: str) -> str | None:
    return value or None


LineText = Annotated[str, StringConstraints(strip_whitespace=True, pattern=_LINE_TEXT)]


class OrderIn(CartIn):
    full_name: Annotated[LineText, StringConstraints(min_length=2, max_length=120)]
    phone: Annotated[str, StringConstraints(max_length=40), AfterValidator(normalise_phone)]
    email: Annotated[LineText, StringConstraints(max_length=254)] | None = None
    city: Annotated[LineText, StringConstraints(min_length=1, max_length=80)]
    address: Annotated[LineText, StringConstraints(min_length=5, max_length=300)]
    note: (
        Annotated[
            str, StringConstraints(strip_whitespace=True, max_length=1000, pattern=_NOTE_TEXT)
        ]
        | None
    ) = None
    # Honeypot: people never see it. Any non-empty value -> fake success (decision D5).
    website: Annotated[str, StringConstraints(max_length=500)] = ""
    items: Annotated[list[CartLineIn], Field(min_length=1, max_length=MAX_LINES)]

    @field_validator("email")
    @classmethod
    def _email(cls, value: str | None) -> str | None:
        if not value:
            return None
        if _EMAIL_RE.fullmatch(value) is None:
            raise ValueError("Email-i nuk është i saktë.")
        return value.lower()

    @field_validator("note")
    @classmethod
    def _note(cls, value: str | None) -> str | None:
        return _optional(value) if value is not None else None

    @property
    def is_honeypot(self) -> bool:
        return bool(self.website.strip())

    def canonical(self) -> dict[str, object]:
        """The normalised request without the honeypot: what `request_hash` covers."""
        return {
            "full_name": self.full_name,
            "phone": self.phone,
            "email": self.email,
            "city": self.city,
            "address": self.address,
            "note": self.note,
            "items": [
                {"product_id": pid, "quantity": qty} for pid, qty in sorted(self.pairs())
            ],
        }


class OrderCreated(BaseModel):
    order_number: str
    total_cents: int


def parse_idempotency_key(value: str) -> uuid.UUID:
    return uuid.UUID(value)
