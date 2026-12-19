"""Transactional emails through Resend's REST API (PLAN.md §5, task 2.4).

Flow for a new order (`schedule_order_emails`, called by the orders router only when the order
was really created, i.e. not on an idempotent replay, the honeypot, a 409 or a 422):
1. In the request, after the commit: read the committed order and its snapshot items, resolve the
   store address, render every message to plain strings.
2. Schedule one FastAPI `BackgroundTask` with those strings. It holds no DB session.
3. The task sends each message once: 10 s timeout, **no retries**, every failure caught and logged.
   Nothing here can change the 201.

Disabled when `RESEND_API_KEY` is unset or empty: one info line per order, no network at all.

Logging: only the order number, the recipient's domain and the HTTP status. Never a full address,
a subject or a body.

Recipients:
- customer: the order's email, if any (order received; status changes);
- store: the private `store_notify_email` setting (not in `/settings/public`), else the
  `STORE_NOTIFY_EMAIL` env value, else no store alert. Each must look like an email.

Security: templates use `autoescape=True` (HTML); subjects lose CR/LF and other control
characters; the From header comes only from config; Reply-To (store alert) is the customer's
email only when it passes `is_safe_email`.

Per-recipient cap (W2-M6): at most `CUSTOMER_EMAIL_CAP` (3) customer emails per address per
24 h, counting order confirmations and status emails together. Keyed by `email_hash` (HMAC of the
lower-cased address; never the plain address), counted when the email is scheduled, in a bounded
in-process `SlidingWindowLimiter` (10 000 addresses, least recently used dropped first). Above
the cap the order is still created and the store alert still goes out; only the customer email is
skipped, logged with the order number only. The cap is **per process**, like the order rate
limit: N workers or instances allow up to 3 × N, and a restart forgets the counts. It does not
merge provider aliases (`a+x@`, dots in Gmail), so each alias has its own 3.

Admin (task 3.3), after `change_status` has committed:
    schedule_status_email(background_tasks, db, order.id, new_status)
"""

import logging
import re
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
from fastapi import BackgroundTasks
from jinja2 import Environment, FileSystemLoader, StrictUndefined
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import get_settings
from app.core.ratelimit import SlidingWindowLimiter, email_hash
from app.models import Setting
from app.models.order import Order
from app.services.catalog import get_public_settings
from app.services.pricing import format_eur

log = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"
SEND_TIMEOUT_SECONDS = 10.0
# Tests replace this with `httpx.MockTransport`; None = the real network.
TRANSPORT: httpx.BaseTransport | None = None

STORE_NOTIFY_SETTING = "store_notify_email"
STATUS_EMAILS = ("confirmed", "shipped", "cancelled")
STATUS_SUBJECT_VERB = {
    "confirmed": "është konfirmuar",
    "shipped": "është nisur",
    "cancelled": "është anuluar",
}

CUSTOMER_EMAIL_CAP = 3
CUSTOMER_EMAIL_WINDOW_SECONDS = 24 * 60 * 60
customer_email_cap = SlidingWindowLimiter(
    CUSTOMER_EMAIL_CAP, CUSTOMER_EMAIL_WINDOW_SECONDS, max_keys=10_000
)

TEMPLATE_DIR = Path(__file__).resolve().parents[1] / "emails"

# Stricter than the order form's check: no characters that mean something in an address header.
_SAFE_EMAIL = re.compile(r"^[^@\s<>()\[\],;:\"\\]+@[^@\s<>()\[\],;:\"\\.]+(\.[^@\s<>()\[\],;:\"\\.]+)+$")
_CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]+")


def _phone_display(phone: str) -> str:
    """`+38344123456` -> `+383 44 123 456`; anything else unchanged."""
    m = re.fullmatch(r"\+383(\d{2})(\d{3})(\d{3})", phone)
    return f"+383 {m.group(1)} {m.group(2)} {m.group(3)}" if m else phone


def _env(autoescape: bool) -> Environment:
    env = Environment(
        loader=FileSystemLoader(TEMPLATE_DIR),
        autoescape=autoescape,
        undefined=StrictUndefined,
        trim_blocks=True,
        lstrip_blocks=True,
        keep_trailing_newline=True,
    )
    env.filters["eur"] = format_eur
    env.filters["phone"] = _phone_display
    return env


_HTML = _env(autoescape=True)
# Plain-text parts are not HTML: escaping would show "&amp;" to the reader. They are never
# rendered by a browser, and the header fields are sanitised separately.
_TEXT = _env(autoescape=False)


# --- plain data ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class EmailLine:
    name: str
    sku: str | None
    quantity: int
    unit_price_cents: int
    line_total_cents: int


@dataclass(frozen=True)
class OrderEmailData:
    """Everything a template needs, copied from the committed order. No ORM objects."""

    order_number: str
    status: str
    customer_name: str
    phone: str
    email: str | None
    city: str
    address: str
    note: str | None
    subtotal_cents: int
    delivery_fee_cents: int
    total_cents: int
    lines: tuple[EmailLine, ...]
    store_phone: str


@dataclass(frozen=True)
class EmailMessage:
    kind: str  # "order_received" | "store_new_order" | "status_<status>", for logs only
    order_number: str
    to: str
    subject: str
    html: str
    text: str
    reply_to: str | None = None


@dataclass(frozen=True)
class EmailConfig:
    api_key: str
    sender: str


# --- helpers -------------------------------------------------------------------------------------


def is_safe_email(value: object) -> bool:
    return isinstance(value, str) and len(value) <= 254 and _SAFE_EMAIL.fullmatch(value) is not None


def clean_subject(subject: str) -> str:
    """No CR/LF (header injection) or other control characters; one line, at most 200 chars."""
    return " ".join(_CONTROL.sub(" ", subject).split())[:200]


def recipient_domain(address: str) -> str:
    return address.rsplit("@", 1)[-1].lower() if "@" in address else "?"


def email_config() -> EmailConfig | None:
    """None when emails are disabled (no key)."""
    settings = get_settings()
    if not settings.emails_enabled or settings.resend_api_key is None:
        return None
    return EmailConfig(settings.resend_api_key.get_secret_value().strip(), settings.email_from)


def resolve_store_email(db: Session) -> str | None:
    """The private setting, else the env value, else None. Invalid values are skipped (warned)."""
    stored = db.scalar(select(Setting.value).where(Setting.key == STORE_NOTIFY_SETTING))
    if isinstance(stored, str) and stored.strip():
        if is_safe_email(stored.strip()):
            return stored.strip()
        log.warning("Setting %r is not a valid email; trying STORE_NOTIFY_EMAIL", STORE_NOTIFY_SETTING)
    env_value = (get_settings().store_notify_email or "").strip()
    if env_value:
        if is_safe_email(env_value):
            return env_value
        log.warning("STORE_NOTIFY_EMAIL is not a valid email; no store alert")
    return None


def load_order_email_data(
    db: Session,
    *,
    order_id: int | None = None,
    order_number: str | None = None,
    store_phone: str | None = None,
) -> OrderEmailData | None:
    """Reads the committed order and its snapshot items (2 queries), plus the store phone from
    settings unless the caller already has it."""
    where = Order.id == order_id if order_id is not None else Order.order_number == order_number
    order = db.scalars(select(Order).where(where).options(selectinload(Order.items))).one_or_none()
    if order is None:
        return None
    if store_phone is None:
        store_phone = get_public_settings(db).phone
    return OrderEmailData(
        order_number=order.order_number,
        status=order.status,
        customer_name=order.customer_name,
        phone=order.phone,
        email=order.email,
        city=order.city,
        address=order.address,
        note=order.note,
        subtotal_cents=order.subtotal_cents,
        delivery_fee_cents=order.delivery_fee_cents,
        total_cents=order.total_cents,
        lines=tuple(
            EmailLine(i.product_name, i.sku, i.quantity, i.unit_price_cents, i.line_total_cents)
            for i in order.items
        ),
        store_phone=store_phone,
    )


# --- rendering -----------------------------------------------------------------------------------


def _render(name: str, **context: Any) -> tuple[str, str]:
    html = _HTML.get_template(f"{name}.html").render(**context)
    text = _TEXT.get_template(f"{name}.txt").render(**context)
    return html, text


def order_received_message(order: OrderEmailData) -> EmailMessage | None:
    if not is_safe_email(order.email):
        return None
    assert order.email is not None
    subject = f"Porosia juaj {order.order_number} u pranua"
    html, text = _render("order_received", order=order, subject=subject)
    return EmailMessage(
        "order_received", order.order_number, order.email, clean_subject(subject), html, text
    )


def store_new_order_message(order: OrderEmailData, to: str) -> EmailMessage:
    subject = f"Porosi e re {order.order_number} — {format_eur(order.total_cents)}"
    html, text = _render("store_new_order", order=order, subject=subject)
    reply_to = order.email if is_safe_email(order.email) else None
    return EmailMessage(
        "store_new_order", order.order_number, to, clean_subject(subject), html, text, reply_to
    )


def status_message(order: OrderEmailData, status: str) -> EmailMessage | None:
    """None for statuses without an email (new, delivered) or an order without a usable email."""
    if status not in STATUS_EMAILS or not is_safe_email(order.email):
        return None
    assert order.email is not None
    subject = f"Porosia juaj {order.order_number} {STATUS_SUBJECT_VERB[status]}"
    html, text = _render("status_changed", order=order, status=status, subject=subject)
    return EmailMessage(
        f"status_{status}", order.order_number, order.email, clean_subject(subject), html, text
    )


def order_created_messages(order: OrderEmailData, store_email: str | None) -> list[EmailMessage]:
    messages = []
    customer = order_received_message(order)
    if customer is not None:
        messages.append(customer)
    if store_email is not None:
        messages.append(store_new_order_message(order, store_email))
    return messages


def allow_customer_email(address: str, kind: str, order_number: str) -> bool:
    """Counts one customer email for `address` unless its 24 h cap is used up."""
    if customer_email_cap.hit(email_hash(address)).allowed:
        return True
    log.info("Customer email %s for %s skipped: recipient cap reached", kind, order_number)
    return False


# --- sending -------------------------------------------------------------------------------------


def _payload(message: EmailMessage, sender: str) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "from": sender,
        "to": [message.to],
        "subject": clean_subject(message.subject),
        "html": message.html,
        "text": message.text,
    }
    if message.reply_to and is_safe_email(message.reply_to):
        payload["reply_to"] = message.reply_to
    return payload


def send_messages(messages: Sequence[EmailMessage], config: EmailConfig) -> None:
    """Background task body. One attempt per message, never raises."""
    try:
        with httpx.Client(timeout=SEND_TIMEOUT_SECONDS, transport=TRANSPORT) as client:
            for message in messages:
                _send_one(client, message, config)
    except Exception as exc:  # e.g. the client itself failed to build
        log.warning("Email client error (%s); %d message(s) not sent", type(exc).__name__, len(messages))


def _send_one(client: httpx.Client, message: EmailMessage, config: EmailConfig) -> None:
    domain = recipient_domain(message.to)
    try:
        response = client.post(
            RESEND_URL,
            json=_payload(message, config.sender),
            headers={
                "Authorization": f"Bearer {config.api_key}",
                # Resend drops a duplicate with the same key for 24 h (we never retry; belt and braces).
                "Idempotency-Key": f"{message.kind}/{message.order_number}",
            },
        )
    except Exception as exc:
        log.warning(
            "Email %s for %s to @%s failed: %s",
            message.kind, message.order_number, domain, type(exc).__name__,
        )  # fmt: skip
        return
    if response.is_success:
        log.info(
            "Email %s for %s to @%s sent (%d)",
            message.kind, message.order_number, domain, response.status_code,
        )  # fmt: skip
    else:
        log.warning(
            "Email %s for %s to @%s rejected (%d)",
            message.kind, message.order_number, domain, response.status_code,
        )  # fmt: skip


def schedule_order_emails(
    tasks: BackgroundTasks, db: Session, order_number: str, store_phone: str | None = None
) -> None:
    """Call after the order has committed and only when it was created. Never raises."""
    config = email_config()
    if config is None:
        log.info("Emails disabled (no RESEND_API_KEY); nothing sent for %s", order_number)
        return
    try:
        data = load_order_email_data(db, order_number=order_number, store_phone=store_phone)
        if data is None:
            log.warning("Order %s not found for emails", order_number)
            return
        messages = [
            m
            for m in order_created_messages(data, resolve_store_email(db))
            if m.kind != "order_received" or allow_customer_email(m.to, m.kind, m.order_number)
        ]
    except Exception:
        log.exception("Could not prepare emails for %s", order_number)
        return
    if messages:
        tasks.add_task(send_messages, messages, config)


def send_status_email(order: OrderEmailData, status: str) -> None:
    """Sends the confirmed/shipped/cancelled email to the customer, if they gave an email.
    Blocking (one HTTP call): run it as a BackgroundTask. No-op when emails are disabled."""
    config = email_config()
    if config is None:
        log.info("Emails disabled (no RESEND_API_KEY); no %s email for %s", status, order.order_number)
        return
    message = status_message(order, status)
    if message is not None:
        send_messages([message], config)


def schedule_status_email(tasks: BackgroundTasks, db: Session, order_id: int, status: str) -> None:
    """For admin (task 3.3): call after `change_status` has committed. Never raises."""
    if status not in STATUS_EMAILS or email_config() is None:
        return
    try:
        data = load_order_email_data(db, order_id=order_id)
    except Exception:
        log.exception("Could not prepare the %s email for order id %s", status, order_id)
        return
    if data is None or not is_safe_email(data.email):
        return
    assert data.email is not None
    if allow_customer_email(data.email, f"status_{status}", data.order_number):
        tasks.add_task(send_status_email, data, status)
