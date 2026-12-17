"""Commerce fixtures.

- `limiter` (autouse): every test gets a fresh, generous order rate limiter, so tests never share
  counts; rate-limit tests install their own with `use_limiter`.
- `committing`: for concurrency tests. Real sessions on separate connections that really commit
  (the shared `db` fixture can't: it is one uncommitted transaction). `get_db` is overridden to
  open a new Session per request; `committing.session()` gives a committing session for setup and
  checks. Afterwards every commerce/catalogue table is TRUNCATEd. Only use it on a dedicated test
  database (the conftest guard already requires a name ending in `_test`).
"""

import uuid
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.db import DB_CONNECT_ARGS, get_db
from app.core.ratelimit import SlidingWindowLimiter, get_order_limiter
from app.main import app

TRUNCATE = (
    "TRUNCATE order_status_history, order_items, orders, product_images, products, categories,"
    " settings CASCADE"
)


@pytest.fixture(autouse=True)
def limiter() -> Iterator[SlidingWindowLimiter]:
    fresh = SlidingWindowLimiter(10_000, 60)
    app.dependency_overrides[get_order_limiter] = lambda: fresh
    yield fresh
    app.dependency_overrides.pop(get_order_limiter, None)


@pytest.fixture
def use_limiter() -> Callable[[SlidingWindowLimiter], None]:
    def install(lim: SlidingWindowLimiter) -> None:
        app.dependency_overrides[get_order_limiter] = lambda: lim

    return install


class Committing:
    def __init__(self, engine: Engine) -> None:
        self.engine = engine
        self.factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def session(self) -> Session:
        return self.factory()


@pytest.fixture
def committing(engine: Engine) -> Iterator[Committing]:
    eng = create_engine(
        engine.url.render_as_string(hide_password=False),
        connect_args=DB_CONNECT_ARGS,
        pool_size=20,
        max_overflow=10,
    )
    helper = Committing(eng)

    def per_request_db() -> Iterator[Session]:
        with helper.session() as session:
            yield session

    app.dependency_overrides[get_db] = per_request_db
    try:
        yield helper
    finally:
        app.dependency_overrides.pop(get_db, None)
        with eng.begin() as conn:
            conn.execute(text(TRUNCATE))
        eng.dispose()


# --- request helpers ------------------------------------------------------------------------------


def order_body(items: list[tuple[int, int]], **overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "full_name": "Arta Krasniqi",
        "phone": "044123456",
        "email": None,
        "city": "Prishtinë",
        "address": "Rr. Nëna Terezë 10",
        "note": None,
        "website": "",
        "items": [{"product_id": pid, "quantity": qty} for pid, qty in items],
    }
    body.update(overrides)
    return body


def new_key() -> str:
    return str(uuid.uuid4())


def post_order(client: TestClient, body: dict[str, Any], key: str | None = None, **headers: str):
    hdrs = {"Idempotency-Key": key or new_key(), **headers}
    return client.post("/api/v1/orders", json=body, headers=hdrs)
