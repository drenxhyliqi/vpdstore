"""QA Wave 2 review (docs/reviews/2026-12-17-wave2.md): quote, orders, idempotency, emails.

Written independently of tests/commerce. Findings that are not fixed yet are `xfail(strict=True)`
with the finding id, so the suite turns red when a fix lands and the owner removes the marker.
"""

import json
import logging
import random
import re
import subprocess
import sys
import threading
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import ApiError
from app.core.ratelimit import SlidingWindowLimiter
from app.main import app
from app.models import Product
from app.models.order import Order, OrderItem
from app.services.orders import change_status
from tests.factories import make_product, set_setting
from tests.security.conftest import Mailbox, RealDb

API = "/api/v1"
NOW = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
API_DIR = Path(__file__).resolve().parents[2]


def body(items: list[tuple[int, int]], **over: Any) -> dict[str, Any]:
    b: dict[str, Any] = {
        "full_name": "Besa Gashi",
        "phone": "045 111 222",
        "email": None,
        "city": "Prishtinë",
        "address": "Rr. Agim Ramadani 5",
        "note": None,
        "website": "",
        "items": [{"product_id": p, "quantity": q} for p, q in items],
    }
    b.update(over)
    return b


def key() -> str:
    return str(uuid.uuid4())


def post(client: TestClient, data: Any, k: str | None = None, **headers: str):
    hdrs = {"Idempotency-Key": k or key(), **headers}
    if isinstance(data, (bytes, str)):
        hdrs["Content-Type"] = "application/json"
        return client.post(f"{API}/orders", content=data, headers=hdrs)
    return client.post(f"{API}/orders", json=data, headers=hdrs)


@pytest.fixture
def raw(client: TestClient) -> TestClient:
    """The real app on the rollback session, answering 500s instead of raising them."""
    return TestClient(app, raise_server_exceptions=False)


# --- Money: one clock for quote and order, window edges ---------------------------------------------


@pytest.mark.parametrize(
    ("moment", "unit"),
    [
        (NOW - timedelta(microseconds=1), 1000),  # just before the start
        (NOW, 650),  # start is inclusive
        (NOW + timedelta(hours=1) - timedelta(microseconds=1), 650),
        (NOW + timedelta(hours=1), 1000),  # end is exclusive
    ],
)
def test_quote_and_order_agree_at_sale_edges(
    client: TestClient, db: Session, pin_now, moment: datetime, unit: int
) -> None:
    set_setting(db, "delivery_fee_cents", 300)
    set_setting(db, "free_delivery_threshold_cents", 10_000_000)
    p = make_product(
        db, price_cents=1000, sale_price_cents=650,
        sale_starts_at=NOW, sale_ends_at=NOW + timedelta(hours=1), stock_qty=9,
    )  # fmt: skip
    db.commit()
    pin_now(moment)
    q = client.post(f"{API}/cart/quote", json={"items": [{"product_id": p.id, "quantity": 3}]})
    assert q.json()["total_cents"] == unit * 3 + 300
    r = post(client, body([(p.id, 3)]))
    assert r.status_code == 201
    assert r.json()["total_cents"] == unit * 3 + 300 == q.json()["total_cents"]


def test_threshold_edge_is_free_delivery(client: TestClient, db: Session) -> None:
    set_setting(db, "delivery_fee_cents", 250)
    set_setting(db, "free_delivery_threshold_cents", 3000)
    p = make_product(db, price_cents=1000, stock_qty=9)
    q = make_product(db, price_cents=999, stock_qty=9)
    db.commit()
    assert post(client, body([(p.id, 3)])).json()["total_cents"] == 3000
    assert post(client, body([(q.id, 3)])).json()["total_cents"] == 2997 + 250


def test_inactive_product_cannot_be_ordered_even_if_in_stock(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=5, is_active=False)
    db.commit()
    r = post(client, body([(p.id, 1)]))
    assert r.status_code == 409 and r.json() == {
        "detail": r.json()["detail"], "code": "out_of_stock", "extra": {"product_ids": [p.id]},
    }  # fmt: skip


# --- Independent concurrency test: many carts, shared stock, duplicate keys, then cancels ----------


def _blast(requests: list[tuple[dict[str, Any], str]]) -> list[Any]:
    barrier = threading.Barrier(len(requests))
    out: list[Any] = [None] * len(requests)

    def run(i: int, b: dict[str, Any], k: str) -> None:
        c = TestClient(app)
        barrier.wait()
        try:
            out[i] = c.post(f"{API}/orders", json=b, headers={"Idempotency-Key": k})
        except Exception as exc:  # reported by the asserts
            out[i] = exc

    ts = [threading.Thread(target=run, args=(i, b, k)) for i, (b, k) in enumerate(requests)]
    for t in ts:
        t.start()
    for t in ts:
        t.join(timeout=60)
    return out


def test_mixed_carts_race_keeps_stock_exact(real_db: RealDb) -> None:
    initial = {}
    with real_db.session() as s:
        set_setting(s, "free_delivery_threshold_cents", 10_000_000)
        set_setting(s, "delivery_fee_cents", 200)
        prices = [1290, 455, 7999]
        stocks = [7, 5, 3]
        products = [make_product(s, price_cents=pr, stock_qty=st) for pr, st in zip(prices, stocks)]
        s.commit()
        ids = [p.id for p in products]
        initial = {p.id: p.stock_qty for p in products}
        price = {p.id: p.price_cents for p in products}

    rng = random.Random(2026)
    requests: list[tuple[dict[str, Any], str]] = []
    for _ in range(24):
        lines = rng.sample(ids, rng.randint(1, 3))
        requests.append((body([(pid, rng.randint(1, 3)) for pid in lines]), key()))
    # 8 exact duplicates (a double click / a retry after a timeout), sent at the same moment.
    requests += [requests[i] for i in rng.sample(range(24), 8)]
    rng.shuffle(requests)

    results = _blast(requests)
    assert all(not isinstance(r, Exception) for r in results), results
    codes = [r.status_code for r in results]
    assert set(codes) <= {201, 409}, codes
    for r in results:
        if r.status_code == 409:
            assert r.json()["code"] == "out_of_stock"

    by_key: dict[str, set[str]] = defaultdict(set)
    for (_, k), r in zip(requests, results):
        if r.status_code == 201:
            by_key[k].add(json.dumps(r.json(), sort_keys=True))
    assert all(len(v) == 1 for v in by_key.values()), "one key, two different 201 bodies"

    with real_db.session() as s:
        orders = s.scalars(select(Order)).all()
        assert len(orders) == len(by_key), "an idempotency key produced two orders"
        assert {str(o.idempotency_key) for o in orders} == set(by_key)
        for o in orders:
            items = s.scalars(select(OrderItem).where(OrderItem.order_id == o.id)).all()
            assert all(i.unit_price_cents == price[i.product_id] for i in items)
            assert o.subtotal_cents == sum(i.line_total_cents for i in items)
            assert o.total_cents == o.subtotal_cents + 200
        for pid in ids:
            stock = s.scalar(select(Product.stock_qty).where(Product.id == pid))
            sold = s.scalar(
                select(func.coalesce(func.sum(OrderItem.quantity), 0)).where(OrderItem.product_id == pid)
            )
            assert stock is not None and stock >= 0
            assert stock + sold == initial[pid], f"product {pid}: stock {stock} + ordered {sold}"
        order_ids = [o.id for o in orders]

    # Every order cancelled twice at the same moment: exactly one cancel each, stock back exactly.
    barrier = threading.Barrier(len(order_ids) * 2)
    outcomes: list[str] = []
    lock = threading.Lock()

    def cancel(oid: int) -> None:
        with real_db.session() as s:
            barrier.wait()
            try:
                change_status(s, oid, "cancelled", None, "qa race")
                res = "ok"
            except ApiError as exc:
                res = exc.code
        with lock:
            outcomes.append(res)

    ts = [threading.Thread(target=cancel, args=(oid,)) for oid in order_ids for _ in range(2)]
    for t in ts:
        t.start()
    for t in ts:
        t.join(timeout=60)
    assert outcomes.count("ok") == len(order_ids)
    assert outcomes.count("invalid_status_transition") == len(order_ids)
    with real_db.session() as s:
        for pid in ids:
            assert s.scalar(select(Product.stock_qty).where(Product.id == pid)) == initial[pid]


def test_deliver_and_cancel_race_one_wins(real_db: RealDb) -> None:
    with real_db.session() as s:
        p = make_product(s, stock_qty=10, sold_count=4)
        s.commit()
        pid = p.id
    r = TestClient(app).post(f"{API}/orders", json=body([(pid, 3)]), headers={"Idempotency-Key": key()})
    assert r.status_code == 201
    with real_db.session() as s:
        oid = s.scalar(select(Order.id).where(Order.order_number == r.json()["order_number"]))
        change_status(s, oid, "confirmed", None)
        change_status(s, oid, "shipped", None)

    barrier = threading.Barrier(2)
    won: dict[str, bool] = {}

    def move(to: str) -> None:
        with real_db.session() as s:
            barrier.wait()
            try:
                change_status(s, oid, to, None)  # type: ignore[arg-type]
                won[to] = True
            except ApiError:
                won[to] = False

    ts = [threading.Thread(target=move, args=(t,)) for t in ("delivered", "cancelled")]
    for t in ts:
        t.start()
    for t in ts:
        t.join(timeout=30)
    assert sorted(won.values()) == [False, True]
    with real_db.session() as s:
        stock, sold = s.execute(select(Product.stock_qty, Product.sold_count).where(Product.id == pid)).one()
    if won["delivered"]:
        assert (stock, sold) == (7, 7)
    else:
        assert (stock, sold) == (10, 4)


# --- Abuse: malformed JSON must be a 4xx, never a 500 ---------------------------------------------


NON_FINITE = [
    '{"items":[{"product_id":1e400,"quantity":1}]}',
    '{"items":[{"product_id":NaN,"quantity":1}]}',
    '{"items":[{"product_id":1,"quantity":-Infinity}]}',
    '{"items":[],"x":Infinity}',
    '{"items":' + "[" * 5000 + "]" * 5000 + "}",  # parses, then the 422 echo recurses
]


@pytest.mark.xfail(strict=True, reason="W2-I1: the 422 body echoes input it cannot encode -> 500")
@pytest.mark.parametrize("raw_body", NON_FINITE)
def test_non_finite_numbers_on_quote_are_4xx(raw: TestClient, raw_body: str) -> None:
    r = raw.post(f"{API}/cart/quote", content=raw_body, headers={"Content-Type": "application/json"})
    assert r.status_code == 422


@pytest.mark.xfail(strict=True, reason="W2-I1: NaN/Infinity echoed in the 422 body -> 500")
def test_non_finite_numbers_on_orders_are_4xx(raw: TestClient) -> None:
    b = json.dumps(body([(1, 1)])).replace('"quantity": 1', '"quantity": NaN')
    assert post(raw, b).status_code == 422


@pytest.mark.parametrize(
    "raw_body",
    [
        "", "nope", "{", "[]", "null", '{"items":[{"product_id":1,"quantity":1}]',
        "[" * 100_000 + "]" * 100_000,  # too deep for json.loads: FastAPI's 400
        '{"items":[{"product_id":99999999999999999999999,"quantity":1}]}',
        '{"items":[{"product_id":1,"quantity":1.0}]}',
        '{"items":[{"product_id":true,"quantity":1}]}',
        '{"items":[{"product_id":1,"quantity":1,"unit_price_cents":1}]}',
    ],
)
def test_malformed_quote_bodies_are_4xx(raw: TestClient, raw_body: str) -> None:
    r = raw.post(f"{API}/cart/quote", content=raw_body, headers={"Content-Type": "application/json"})
    assert 400 <= r.status_code < 500


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("full_name", "Besa\x00Gashi"),
        ("address", "Rr. 1\x00"),
        ("note", "a\x00b"),
        ("full_name", "Besa‮Gashi"),  # bidi override is not a C0/C1 control: accepted or 422
        ("full_name", "Besa 😀 Gashi"),
        ("address", "Rr. Nëna Terezë, Çagllavicë"),
        ("note", "x" * 1001),
        ("website", "x" * 501),
    ],
)
def test_odd_text_never_500s(raw: TestClient, db: Session, field: str, value: str) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    r = post(raw, json.dumps(body([(p.id, 1)], **{field: value})))
    assert r.status_code in (201, 422), (r.status_code, r.text[:200])


@pytest.mark.xfail(strict=True, reason="W2-I1: a lone surrogate is echoed in the 422 -> 500")
def test_lone_surrogate_is_4xx(raw: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    r = post(raw, json.dumps(body([(p.id, 1)], full_name="Besa \ud800 Gashi")))
    assert r.status_code == 422


@pytest.mark.xfail(strict=True, reason="W2-I2: no body size limit; the 422 echoes the whole input")
def test_large_body_is_refused_without_echoing_it(raw: TestClient) -> None:
    big = json.dumps({"items": [], "pad": "a" * 2_000_000})
    r = raw.post(f"{API}/cart/quote", content=big, headers={"Content-Type": "application/json"})
    assert r.status_code in (413, 422)
    assert len(r.content) < 20_000, f"{len(r.content)} bytes echoed back"


# --- Abuse: rate limit and client IP ----------------------------------------------------------------


def test_spoofed_forwarding_headers_do_not_reset_the_limit(
    client: TestClient, db: Session, set_limiter
) -> None:
    set_limiter(SlidingWindowLimiter(3, 60))
    p = make_product(db, stock_qty=50)
    db.commit()
    codes = [
        post(
            client, body([(p.id, 1)], website="bot"),
            **{"X-Forwarded-For": f"10.9.0.{i}", "X-Real-IP": f"10.9.0.{i}",
               "Forwarded": f"for=10.9.0.{i}", "CF-Connecting-IP": f"10.9.0.{i}"},
        ).status_code
        for i in range(5)
    ]  # fmt: skip
    assert codes == [201, 201, 201, 429, 429]


@pytest.mark.xfail(
    strict=True, reason="W2-M1: a city 422 is counted by the rate limit (contract: 422s don't count)"
)
def test_city_422_does_not_count_toward_rate_limit(client: TestClient, db: Session, set_limiter) -> None:
    set_limiter(SlidingWindowLimiter(2, 60))
    p = make_product(db, stock_qty=5)
    db.commit()
    for _ in range(2):
        assert post(client, body([(p.id, 1)], city="Atlantis")).status_code == 422
    assert post(client, body([(p.id, 1)])).status_code == 201


# --- Idempotency-Key format ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "bad",
    [
        "",
        "not-a-uuid",
        str(uuid.uuid1()),  # version 1
        "00000000-0000-0000-0000-000000000000",
        uuid.uuid4().hex,  # no hyphens
        "{" + str(uuid.uuid4()) + "}",
        "urn:uuid:" + str(uuid.uuid4()),
        str(uuid.uuid4()) + "0",
        str(uuid.uuid4())[:-1] + "g",
        str(uuid.uuid4()).replace("-", "‐"),  # unicode hyphen
        "x" * 5000,
    ],
)
def test_bad_idempotency_keys_are_422_and_store_nothing(client: TestClient, db: Session, bad: str) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    try:
        r = client.post(f"{API}/orders", json=body([(p.id, 1)]), headers={"Idempotency-Key": bad})
    except UnicodeEncodeError:
        pytest.skip("httpx refuses non-ASCII header values; the server never sees them")
    assert r.status_code == 422
    assert db.scalar(select(func.count()).select_from(Order)) == 0
    assert db.scalar(select(Product.stock_qty).where(Product.id == p.id)) == 5


def test_same_key_same_cart_other_phone_format_is_a_replay(client: TestClient, db: Session) -> None:
    """The hash covers the normalised request: "045 111 222" and "+38345111222" are one order."""
    p = make_product(db, stock_qty=5)
    db.commit()
    k = key()
    a = post(client, body([(p.id, 2)], phone="045 111 222"), k)
    b = post(client, body([(p.id, 1), (p.id, 1)], phone="+383 45 111 222", website=""), k)
    assert a.status_code == b.status_code == 201 and a.json() == b.json()
    assert db.scalar(select(Product.stock_qty).where(Product.id == p.id)) == 3


def test_same_key_other_note_is_conflict_and_touches_nothing(client: TestClient, db: Session) -> None:
    p = make_product(db, stock_qty=5)
    db.commit()
    k = key()
    assert post(client, body([(p.id, 1)]), k).status_code == 201
    r = post(client, body([(p.id, 1)], note="Thirrni para orës 5"), k)
    assert r.status_code == 409 and r.json()["code"] == "idempotency_conflict"
    assert db.scalar(select(Product.stock_qty).where(Product.id == p.id)) == 4
    assert db.scalar(select(func.count()).select_from(Order)) == 1


# --- CORS --------------------------------------------------------------------------------------------


@pytest.mark.parametrize("origin", ["https://evil.example", "null", "http://localhost:3000.evil.example"])
def test_unknown_origin_gets_no_cors_on_orders(client: TestClient, origin: str) -> None:
    pre = client.options(
        f"{API}/orders",
        headers={
            "Origin": origin, "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,idempotency-key",
        },
    )  # fmt: skip
    assert pre.status_code == 400
    assert "access-control-allow-origin" not in pre.headers
    r = client.post(f"{API}/cart/quote", json={"items": []}, headers={"Origin": origin})
    assert "access-control-allow-origin" not in r.headers


# --- Honeypot (D5) -----------------------------------------------------------------------------------


def test_honeypot_touches_nothing_and_sends_nothing(
    client: TestClient, db: Session, mailbox: Mailbox
) -> None:
    mailbox.enable()
    p = make_product(db, stock_qty=2)
    db.commit()
    r = post(client, body([(p.id, 2)], website="http://spam", email="bot@qa.test"))
    assert r.status_code == 201
    assert re.fullmatch(r"VPD-\d{4}-\d{6}", r.json()["order_number"])
    assert db.scalar(select(func.count()).select_from(Order)) == 0
    assert db.scalar(select(Product.stock_qty).where(Product.id == p.id)) == 2
    assert mailbox.requests == []


# --- Emails ------------------------------------------------------------------------------------------


EVIL = {
    "full_name": '<img src=x onerror="alert(1)"> Gashi',
    "address": 'Rr. "><script>alert(2)</script> 5',
    "note": '</p><a href="https://evil.example/login">Hyni këtu</a>\n<b>bold</b>',
    "email": "klienti@qa.test",
}


def test_customer_html_is_escaped_in_every_email(client: TestClient, db: Session, mailbox: Mailbox) -> None:
    mailbox.enable()
    p = make_product(db, stock_qty=5, name="Gotë <b>uji</b> & çaj")
    db.commit()
    assert post(client, body([(p.id, 1)], **EVIL)).status_code == 201
    payloads = mailbox.payloads
    assert sorted(x["to"][0] for x in payloads) == ["dyqani@qa.test", "klienti@qa.test"]
    for m in payloads:
        html = m["html"]
        for raw_tag in ("<img", "<script", 'href="https://evil', "<b>"):
            assert raw_tag not in html, (m["to"], raw_tag)
        assert "&lt;script&gt;" in html or "&lt;img" in html
        assert "\r" not in m["subject"] and "\n" not in m["subject"]
        assert m["from"] == "VPD Store <porosi@qa.test>"


def test_replay_and_conflict_send_no_mail(client: TestClient, db: Session, mailbox: Mailbox) -> None:
    mailbox.enable()
    p = make_product(db, stock_qty=5)
    db.commit()
    k = key()
    assert post(client, body([(p.id, 1)], email="a@qa.test"), k).status_code == 201
    sent = len(mailbox.requests)
    assert sent == 2
    assert post(client, body([(p.id, 1)], email="a@qa.test"), k).status_code == 201
    assert post(client, body([(p.id, 1)], email="b@qa.test"), k).status_code == 409
    assert len(mailbox.requests) == sent


def test_failed_send_keeps_201_and_logs_no_address(
    client: TestClient, db: Session, mailbox: Mailbox, caplog: pytest.LogCaptureFixture
) -> None:
    mailbox.enable()
    mailbox.status = 500
    p = make_product(db, stock_qty=5)
    db.commit()
    with caplog.at_level(logging.DEBUG):
        r = post(client, body([(p.id, 1)], email="sekret.person@qa.test", address="Rr. Sekrete 77"))
    assert r.status_code == 201
    assert "rejected (500)" in caplog.text
    for secret in ("sekret.person", "Rr. Sekrete", "re_qa_fake_key", "Besa Gashi"):
        assert secret not in caplog.text


# --- Logging: app INFO/WARNING lines must reach the process output -----------------------------------


@pytest.mark.xfail(strict=True, reason="W2-I3: no logging config; app.* INFO lines are dropped")
def test_app_info_lines_reach_stderr_under_uvicorn_logging() -> None:
    """Runs in a fresh interpreter (pytest installs its own root handlers): import the app, apply
    uvicorn's default logging config as `uvicorn app.main:app` does, then log one INFO line."""
    code = (
        "import logging, logging.config, uvicorn.config\n"
        "logging.config.dictConfig(uvicorn.config.LOGGING_CONFIG)\n"
        "import app.main\n"
        "logging.getLogger('app.services.email').info('QA-INFO-PROBE')\n"
    )
    out = subprocess.run(
        [sys.executable, "-c", code], cwd=API_DIR, capture_output=True, text=True, timeout=60
    )
    assert out.returncode == 0, out.stderr
    assert "QA-INFO-PROBE" in out.stderr + out.stdout
