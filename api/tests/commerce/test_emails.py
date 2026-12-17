"""Order emails (task 2.4). Never real network: the autouse `outbox` fixture records requests."""

import logging
import re

import httpx
import pytest
from fastapi import BackgroundTasks
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.order import Order
from app.services import email as email_service
from app.services.email import (
    EmailLine,
    OrderEmailData,
    clean_subject,
    load_order_email_data,
    order_created_messages,
    schedule_status_email,
    status_message,
    store_new_order_message,
)
from app.services.pricing import format_eur
from tests.commerce.conftest import Outbox, new_key, order_body, post_order
from tests.factories import make_product, set_setting

STORE = "dyqani@vpd.test"


@pytest.fixture
def product(db: Session):
    p = make_product(db, name="Tenxhere çeliku", sku="TX-1", price_cents=1500, stock_qty=20)
    set_setting(db, "phone", "+383 44 000 000")
    db.commit()
    return p


def place(client: TestClient, product, **overrides) -> httpx.Response:
    r = post_order(client, order_body([(product.id, 2)], **overrides))
    assert r.status_code == 201, r.text
    return r


def sample(**overrides) -> OrderEmailData:
    values = dict(
        order_number="VPD-2026-000123",
        status="new",
        customer_name="Arta Krasniqi",
        phone="+38344123456",
        email="arta@example.com",
        city="Prishtinë",
        address="Rr. Nëna Terezë 10",
        note=None,
        subtotal_cents=8370,
        delivery_fee_cents=200,
        total_cents=8570,
        lines=(
            EmailLine("Tenxhere çeliku", "TX-1", 2, 1500, 3000),
            EmailLine("Set gotash", None, 1, 5370, 5370),
        ),
        store_phone="+383 44 000 000",
    )
    values.update(overrides)
    return OrderEmailData(**values)  # type: ignore[arg-type]


# --- who gets what --------------------------------------------------------------------------------


def test_order_with_email_sends_customer_and_store(
    client: TestClient, db: Session, product, outbox: Outbox
) -> None:
    outbox.enable()
    number = place(client, product, email="Arta@Example.com").json()["order_number"]
    assert outbox.recipients() == ["arta@example.com", STORE]
    customer, store = outbox.payloads
    for request in outbox.requests:
        assert str(request.url) == "https://api.resend.com/emails"
        assert request.headers["authorization"] == "Bearer re_test_key"
    for payload in (customer, store):
        assert payload["from"] == "VPD Store <porosi@vpd.test>"
        assert payload["html"].startswith("<!DOCTYPE html>") and "#E11218" in payload["html"]
        assert payload["text"].strip() and "<" not in payload["text"].split("\n", 1)[0]
        for part in (payload["html"], payload["text"]):
            assert "pagesa bëhet në dorëzim" in part.lower()
            assert "32,00 €" in part  # 2 x 15,00 € + 2,00 € delivery, from the DB
    assert customer["subject"] == f"Porosia juaj {number} u pranua"
    assert "reply_to" not in customer
    assert store["subject"] == f"Porosi e re {number} — 32,00 €"
    assert store["reply_to"] == "arta@example.com"
    assert 'href="tel:+38344123456"' in store["html"]
    assert "+383 44 000 000" in customer["html"]  # store phone


def test_order_without_email_sends_store_only(
    client: TestClient, db: Session, product, outbox: Outbox
) -> None:
    outbox.enable()
    place(client, product)
    assert outbox.recipients() == [STORE]
    assert "reply_to" not in outbox.payloads[0]


def test_no_store_address_sends_customer_only(
    client: TestClient, db: Session, product, outbox: Outbox
) -> None:
    outbox.enable(store_notify_email=None)
    place(client, product, email="arta@example.com")
    assert outbox.recipients() == ["arta@example.com"]


def test_private_setting_beats_env(client: TestClient, db: Session, product, outbox: Outbox) -> None:
    outbox.enable(store_notify_email="env@vpd.test")
    set_setting(db, "store_notify_email", "porosi@dyqani.test")
    db.commit()
    place(client, product)
    assert outbox.recipients() == ["porosi@dyqani.test"]


def test_invalid_setting_falls_back_to_env(client: TestClient, db: Session, product, outbox: Outbox) -> None:
    outbox.enable(store_notify_email="env@vpd.test")
    set_setting(db, "store_notify_email", "not an email\r\nBcc: x@y.z")
    db.commit()
    place(client, product)
    assert outbox.recipients() == ["env@vpd.test"]


def test_invalid_env_store_address_is_skipped(
    client: TestClient, db: Session, product, outbox: Outbox
) -> None:
    outbox.enable(store_notify_email="dyqani <x@y.z>")
    place(client, product)
    assert outbox.requests == []


def test_private_setting_is_not_public(client: TestClient, db: Session, outbox: Outbox) -> None:
    set_setting(db, "store_notify_email", "porosi@dyqani.test")
    db.commit()
    body = client.get("/api/v1/settings/public").json()
    assert "store_notify_email" not in body and "porosi@dyqani.test" not in str(body)


# --- when nothing is sent -------------------------------------------------------------------------


def test_key_unset_sends_nothing_and_logs_once(
    client: TestClient, db: Session, product, outbox: Outbox, caplog: pytest.LogCaptureFixture
) -> None:
    outbox.configure(resend_api_key=None, store_notify_email=STORE)
    with caplog.at_level(logging.INFO, logger="app.services.email"):
        number = place(client, product, email="arta@example.com").json()["order_number"]
    assert outbox.requests == []
    lines = [r.getMessage() for r in caplog.records if r.name == "app.services.email"]
    assert lines == [f"Emails disabled (no RESEND_API_KEY); nothing sent for {number}"]


def test_empty_key_counts_as_unset(client: TestClient, db: Session, product, outbox: Outbox) -> None:
    outbox.configure(resend_api_key="  ", store_notify_email=STORE)
    place(client, product)
    assert outbox.requests == []


def test_idempotent_replay_sends_nothing_new(
    client: TestClient, db: Session, product, outbox: Outbox
) -> None:
    outbox.enable()
    body, key = order_body([(product.id, 1)], email="arta@example.com"), new_key()
    first = post_order(client, body, key)
    assert first.status_code == 201 and len(outbox.requests) == 2
    again = post_order(client, body, key)
    assert again.status_code == 201 and again.json() == first.json()
    assert len(outbox.requests) == 2


def test_honeypot_sends_nothing(client: TestClient, db: Session, product, outbox: Outbox) -> None:
    outbox.enable()
    r = post_order(client, order_body([(product.id, 1)], email="a@b.test", website="http://spam"))
    assert r.status_code == 201
    assert outbox.requests == []


def test_out_of_stock_sends_nothing(client: TestClient, db: Session, product, outbox: Outbox) -> None:
    outbox.enable()
    low = make_product(db, stock_qty=1)
    db.commit()
    r = post_order(client, order_body([(low.id, 2)], email="a@b.test"))
    assert r.status_code == 409
    assert outbox.requests == []


def test_validation_error_sends_nothing(client: TestClient, db: Session, product, outbox: Outbox) -> None:
    outbox.enable()
    r = post_order(client, order_body([(product.id, 1)], phone="123"))
    assert r.status_code == 422
    r = post_order(client, order_body([(product.id, 1)], city="Paris"))
    assert r.status_code == 422
    assert outbox.requests == []


# --- failures never change the 201 ----------------------------------------------------------------


def test_transport_error_still_201_and_logged(
    client: TestClient, db: Session, product, outbox: Outbox, caplog: pytest.LogCaptureFixture
) -> None:
    outbox.enable()

    def boom(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("timed out", request=request)

    outbox.respond = boom
    with caplog.at_level(logging.INFO, logger="app.services.email"):
        number = place(client, product, email="arta@example.com").json()["order_number"]
    assert len(outbox.requests) == 2  # one attempt each, no retry
    failures = [r.getMessage() for r in caplog.records if r.levelno == logging.WARNING]
    assert failures == [
        f"Email order_received for {number} to @example.com failed: ConnectTimeout",
        f"Email store_new_order for {number} to @vpd.test failed: ConnectTimeout",
    ]
    assert db.scalar(select(Order.id).where(Order.order_number == number)) is not None


def test_resend_500_still_201_and_logged_without_addresses(
    client: TestClient, db: Session, product, outbox: Outbox, caplog: pytest.LogCaptureFixture
) -> None:
    outbox.enable()
    outbox.respond = lambda _r: httpx.Response(500, json={"message": "arta@example.com broke"})
    with caplog.at_level(logging.INFO, logger="app.services.email"):
        number = place(client, product, email="arta@example.com").json()["order_number"]
    assert len(outbox.requests) == 2
    text = "\n".join(r.getMessage() for r in caplog.records)
    assert f"Email order_received for {number} to @example.com rejected (500)" in text
    assert "arta@example.com" not in text and "Arta" not in text


def test_prepare_failure_never_fails_the_order(
    client: TestClient, db: Session, product, outbox: Outbox, monkeypatch: pytest.MonkeyPatch
) -> None:
    outbox.enable()

    def broken(*_a, **_k):
        raise RuntimeError("template bug")

    monkeypatch.setattr(email_service, "order_created_messages", broken)
    place(client, product)
    assert outbox.requests == []


# --- content and safety ---------------------------------------------------------------------------


def test_customer_text_is_escaped(client: TestClient, db: Session, product, outbox: Outbox) -> None:
    outbox.enable()
    place(
        client,
        product,
        full_name='Arta "<script>alert(1)</script>"',
        email="arta@example.com",
        address='Rr. <b onmouseover="x">Nëna</b> & Terezë',
        note="<img src=x onerror=alert(1)>\nrreshti i dytë",
    )
    for payload in outbox.payloads:
        html = payload["html"]
        assert "<script>" not in html and "<img" not in html and "<b " not in html
        assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html
        assert "Arta &#34;&lt;script&gt;" in html
        assert "&lt;b onmouseover=&#34;x&#34;&gt;Nëna&lt;/b&gt; &amp; Terezë" in html
        assert "&lt;img src=x onerror=alert(1)&gt;<br>rreshti i dytë" in html
        # Plain text is not HTML: it shows the characters as typed.
        assert 'Arta "<script>alert(1)</script>"' in payload["text"]


def test_subject_has_no_cr_lf() -> None:
    assert clean_subject("Porosi e re\r\nBcc: x@y.z ok\tend") == "Porosi e re Bcc: x@y.z ok end"
    message = store_new_order_message(sample(order_number="VPD-2026-1\r\nBcc: evil@x.y"), STORE)
    assert "\r" not in message.subject and "\n" not in message.subject
    assert message.subject == "Porosi e re VPD-2026-1 Bcc: evil@x.y — 85,70 €"


def test_unsafe_customer_email_gets_no_mail_and_no_reply_to() -> None:
    # The order form accepts it (`[^@\s]+@...`), but it is not safe in an address header.
    data = sample(email='a"b,c@example.com')
    messages = order_created_messages(data, STORE)
    assert [m.to for m in messages] == [STORE]
    assert messages[0].reply_to is None


@pytest.mark.parametrize(
    ("cents", "text"),
    [(0, "0,00 €"), (5, "0,05 €"), (999, "9,99 €"), (8570, "85,70 €"), (123450, "1.234,50 €"),
     (100000000, "1.000.000,00 €"), (-150, "-1,50 €")],
)  # fmt: skip
def test_format_eur_matches_frontend(cents: int, text: str) -> None:
    assert format_eur(cents) == text


def test_free_delivery_shows_falas() -> None:
    message = order_created_messages(sample(delivery_fee_cents=0, total_cents=8370), None)[0]
    assert "Falas" in message.html and "Dërgesa: Falas" in message.text


@pytest.mark.parametrize(
    ("status", "subject", "phrase"),
    [
        ("confirmed", "Porosia juaj VPD-2026-000123 është konfirmuar", "është konfirmuar"),
        ("shipped", "Porosia juaj VPD-2026-000123 është nisur", "është nisur"),
        ("cancelled", "Porosia juaj VPD-2026-000123 është anuluar", "është anuluar"),
    ],
)
def test_status_templates_render(status: str, subject: str, phrase: str) -> None:
    message = status_message(sample(customer_name="<i>Arta</i>"), status)
    assert message is not None
    assert (message.to, message.subject) == ("arta@example.com", subject)
    assert phrase in message.html and phrase in message.text
    assert "&lt;i&gt;Arta&lt;/i&gt;" in message.html
    assert "85,70 €" in message.html and "85,70 €" in message.text
    assert message.text.startswith("VPD Store")


def test_status_without_email_or_template_is_none() -> None:
    assert status_message(sample(email=None), "confirmed") is None
    assert status_message(sample(), "delivered") is None
    assert status_message(sample(), "new") is None


def test_order_emails_have_text_alternative_and_albanian() -> None:
    for message in order_created_messages(sample(note="Telefononi para"), STORE):
        assert message.text.strip() and message.html.strip()
        assert "pagesa bëhet në dorëzim" in message.html.lower()
        assert "Telefononi para" in message.html and "Telefononi para" in message.text
        assert re.search(r"Nëntotali.*83,70 €", message.text)


def test_schedule_status_email_for_admin(client: TestClient, db: Session, product, outbox: Outbox) -> None:
    number = place(client, product, email="arta@example.com").json()["order_number"]
    order_id = db.scalar(select(Order.id).where(Order.order_number == number))
    assert order_id is not None
    outbox.enable()
    data = load_order_email_data(db, order_id=order_id)
    assert data is not None and data.lines[0].name == "Tenxhere çeliku"  # from the snapshot
    tasks = BackgroundTasks()
    schedule_status_email(tasks, db, order_id, "shipped")
    schedule_status_email(tasks, db, order_id, "delivered")  # no template: nothing scheduled
    assert len(tasks.tasks) == 1
    for task in tasks.tasks:
        task.func(*task.args, **task.kwargs)
    assert outbox.recipients() == ["arta@example.com"]
    assert outbox.payloads[0]["subject"] == f"Porosia juaj {number} është nisur"


# --- config ---------------------------------------------------------------------------------------

PROD = dict(
    env="production",
    jwt_secret="x" * 40,
    web_origin="https://www.vpd.test",
    database_url="postgresql+psycopg://shop:pw@db.vpd.test:5432/vpd",
)


def test_production_without_key_starts_with_a_warning(caplog: pytest.LogCaptureFixture) -> None:
    from app.core.config import Settings

    with caplog.at_level(logging.WARNING, logger="app.core.config"):
        settings = Settings(_env_file=None, resend_api_key=None, **PROD)  # type: ignore[call-arg]
    assert not settings.emails_enabled
    assert [r.getMessage() for r in caplog.records] == [
        "RESEND_API_KEY is not set: order emails are disabled"
    ]
    caplog.clear()
    with caplog.at_level(logging.WARNING, logger="app.core.config"):
        settings = Settings(_env_file=None, resend_api_key="re_live", **PROD)  # type: ignore[call-arg]
    assert settings.emails_enabled and caplog.records == []
    assert "re_live" not in repr(settings)  # SecretStr
