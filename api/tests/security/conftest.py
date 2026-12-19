"""QA fixtures for tests/security (independent of tests/commerce/conftest.py on purpose).

- `no_email_network` (autouse): the email module gets a transport that records and refuses every
  request, and settings with no Resend key, whatever `api/.env` says. A QA test can never send mail.
- `qa_limiter` (autouse): a fresh, generous order rate limiter per test; tests that check the limit
  install their own with `set_limiter`.
- `real_db`: committing sessions on their own engine, for real races. Cleans up by TRUNCATE.
"""

import json
from collections.abc import Callable, Iterator
from typing import Any

import httpx
import pytest
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.core.db import DB_CONNECT_ARGS, get_db
from app.core.ratelimit import SlidingWindowLimiter, get_order_limiter
from app.main import app
from app.services import email as email_service


class Mailbox:
    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.monkeypatch = monkeypatch
        self.requests: list[httpx.Request] = []
        self.status = 200
        monkeypatch.setattr(email_service, "TRANSPORT", httpx.MockTransport(self._handle))
        self.settings(resend_api_key=None)

    def _handle(self, request: httpx.Request) -> httpx.Response:
        assert request.url.host == "api.resend.com"
        self.requests.append(request)
        return httpx.Response(self.status, json={"id": "qa"})

    def settings(self, **values: Any) -> None:
        values.setdefault("email_from", "VPD Store <porosi@qa.test>")
        values.setdefault("store_notify_email", "dyqani@qa.test")
        s = Settings(_env_file=None, **values)  # type: ignore[call-arg]
        self.monkeypatch.setattr(email_service, "get_settings", lambda: s)

    def enable(self) -> None:
        self.settings(resend_api_key="re_qa_fake_key")

    @property
    def payloads(self) -> list[dict[str, Any]]:
        return [json.loads(r.content) for r in self.requests]


@pytest.fixture(autouse=True)
def mailbox(monkeypatch: pytest.MonkeyPatch) -> Mailbox:
    return Mailbox(monkeypatch)


@pytest.fixture(autouse=True)
def qa_limiter() -> Iterator[SlidingWindowLimiter]:
    fresh = SlidingWindowLimiter(100_000, 60)
    app.dependency_overrides[get_order_limiter] = lambda: fresh
    yield fresh
    app.dependency_overrides.pop(get_order_limiter, None)


@pytest.fixture
def set_limiter() -> Callable[[SlidingWindowLimiter], None]:
    def install(lim: SlidingWindowLimiter) -> None:
        app.dependency_overrides[get_order_limiter] = lambda: lim

    return install


class RealDb:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine
        self.factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def session(self) -> Session:
        return self.factory()


@pytest.fixture
def real_db(engine: Engine) -> Iterator[RealDb]:
    eng = create_engine(
        engine.url.render_as_string(hide_password=False),
        connect_args=DB_CONNECT_ARGS,
        pool_size=40,
        max_overflow=10,
    )
    helper = RealDb(eng)

    def per_request() -> Iterator[Session]:
        with helper.session() as s:
            yield s

    app.dependency_overrides[get_db] = per_request
    try:
        yield helper
    finally:
        app.dependency_overrides.pop(get_db, None)
        with eng.begin() as conn:
            conn.execute(
                text(
                    "TRUNCATE order_status_history, order_items, orders, product_images, products,"
                    " categories, settings CASCADE"
                )
            )
        eng.dispose()
