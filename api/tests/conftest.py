"""Shared pytest fixtures.

Database tests run against Postgres (`TEST_DATABASE_URL`, default the `vpd_test` database), never
SQLite and never the dev `vpd` database: search needs unaccent/pg_trgm and orders need row locks.

- `engine` (session): runs `alembic upgrade head` once on the test database. Only tests that use
  `db`/`client` trigger it, so pure unit tests (test_health.py, test_config.py) need no database.
- `db` (per test): a Session inside an outer transaction that is rolled back after the test.
  The session uses `join_transaction_mode="create_savepoint"`, so code under test may call
  `commit()`/`rollback()` freely; nothing is ever persisted.
- `client`: a TestClient whose `get_db` returns that same session.
- `pin_now`: pins `get_now` (the API's clock) to a given datetime for sale/banner window edges.
- `count_queries`: counts SQL statements, for N+1 guards.
- `alembic_config`: Alembic on the test database, for migration tests (tests/test_migration_0004.py
  shows the pattern: commit through `engine`, clean up in `finally`, end at head).

Concurrency tests (e.g. two orders racing for the last item with SELECT ... FOR UPDATE) cannot use
`db`: everything there is one uncommitted transaction on one connection. Commerce adds its own
committing fixture with separate connections and explicit cleanup; keep this one rollback-only.

Autouse guards for every test (subdirectory conftests run after these and may override them):
- `_no_real_email`: the email module gets an `httpx.MockTransport` that fails the test if it is
  ever called, and settings with no Resend key (emails disabled), whatever `api/.env` says.
  `tests/commerce/conftest.py::outbox` and `tests/security/conftest.py::mailbox` replace both.
- `_fresh_order_limiter`: a new order rate limiter (the real 5/minute) per test, so tests never
  share counts. Commerce's `limiter`/`use_limiter` and QA's `qa_limiter` override it.
- `_app_logs_propagate`: `configure_logging()` sets `propagate=False` on the `app` logger; tests
  turn it back on so pytest's `caplog` (a root handler) sees `app.*` records.

Factories for test data live in `tests/factories.py`.
"""

import logging
import os
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.db import DB_CONNECT_ARGS, get_db
from app.core.logging import APP_LOGGER
from app.core.ratelimit import (
    ORDER_RATE_LIMIT,
    ORDER_RATE_WINDOW_SECONDS,
    SlidingWindowLimiter,
    get_order_limiter,
)
from app.main import app
from app.services import email as email_service
from app.services.catalog import get_now

API_DIR = Path(__file__).resolve().parents[1]
DEFAULT_TEST_DATABASE_URL = "postgresql+psycopg://vpd:vpd@localhost:55432/vpd_test"


def _test_database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL", DEFAULT_TEST_DATABASE_URL)
    database = make_url(url).database or ""
    if not database.endswith("_test"):
        pytest.exit(
            f"TEST_DATABASE_URL must point at a database whose name ends in _test (got {database!r})",
            returncode=2,
        )
    return url


@pytest.fixture(autouse=True)
def _no_real_email(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise AssertionError(f"test tried to send email to {request.url}")

    monkeypatch.setattr(email_service, "TRANSPORT", httpx.MockTransport(refuse))
    disabled = Settings(_env_file=None, resend_api_key=None)  # type: ignore[call-arg]
    monkeypatch.setattr(email_service, "get_settings", lambda: disabled)


@pytest.fixture(autouse=True)
def _fresh_order_limiter() -> Iterator[SlidingWindowLimiter]:
    fresh = SlidingWindowLimiter(ORDER_RATE_LIMIT, ORDER_RATE_WINDOW_SECONDS)
    app.dependency_overrides[get_order_limiter] = lambda: fresh
    yield fresh
    app.dependency_overrides.pop(get_order_limiter, None)


@pytest.fixture(autouse=True)
def _app_logs_propagate() -> Iterator[None]:
    log = logging.getLogger(APP_LOGGER)
    before = log.propagate
    log.propagate = True
    yield
    log.propagate = before


@pytest.fixture(scope="session")
def alembic_config() -> Config:
    """Alembic pointed at the test database (for migration tests; always leave it at head)."""
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", _test_database_url().replace("%", "%%"))
    cfg.attributes["configure_logger"] = False
    return cfg


@pytest.fixture(scope="session")
def engine(alembic_config: Config) -> Iterator[Engine]:
    command.upgrade(alembic_config, "head")

    eng = create_engine(_test_database_url(), connect_args=DB_CONNECT_ARGS)
    yield eng
    eng.dispose()


@pytest.fixture
def db(engine: Engine) -> Iterator[Session]:
    connection = engine.connect()
    outer = connection.begin()
    session = Session(
        bind=connection,
        join_transaction_mode="create_savepoint",
        autoflush=False,
        expire_on_commit=False,
    )
    try:
        yield session
    finally:
        session.close()
        outer.rollback()
        connection.close()


@pytest.fixture
def client(db: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_db] = lambda: db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(get_now, None)


@pytest.fixture
def pin_now() -> Iterator[Callable[[datetime], None]]:
    """`pin_now(dt)` makes the API see `dt` as the current time."""

    def pin(moment: datetime) -> None:
        app.dependency_overrides[get_now] = lambda: moment

    yield pin
    app.dependency_overrides.pop(get_now, None)


@pytest.fixture
def count_queries(db: Session) -> Callable[[], "QueryCounter"]:
    """`with count_queries() as counter: ...` then `counter.count`."""
    connection = db.connection()

    @contextmanager
    def counting() -> Iterator[QueryCounter]:
        counter = QueryCounter()

        def before(*_args: object, **_kwargs: object) -> None:
            counter.count += 1

        event.listen(connection, "before_cursor_execute", before)
        try:
            yield counter
        finally:
            event.remove(connection, "before_cursor_execute", before)

    return counting  # type: ignore[return-value]


class QueryCounter:
    count = 0
