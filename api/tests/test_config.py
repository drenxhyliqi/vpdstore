import pytest
from pydantic import ValidationError

from fastapi.testclient import TestClient

from app.core.config import DEFAULT_DATABASE_URL, Settings
from app.main import create_app

STRONG_SECRET = "x" * 40
PROD_DATABASE_URL = "postgresql+psycopg://shop:long-random-password@db.vpd.test:5432/vpd"


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    # Real env vars (e.g. Docker Compose's WEB_ORIGIN) must not leak into these tests.
    for name in ("ENV", "WEB_ORIGIN", "JWT_SECRET", "DATABASE_URL"):
        monkeypatch.delenv(name, raising=False)


def make(**overrides: str) -> Settings:
    # _env_file=None: tests must not depend on the developer's api/.env.
    return Settings(_env_file=None, **overrides)  # type: ignore[call-arg]


def test_cors_origins_parses_comma_separated_list() -> None:
    s = make(web_origin=" https://www.vpd.test/ , https://vpd.test,")
    assert s.cors_origins == ["https://www.vpd.test", "https://vpd.test"]


def test_development_accepts_defaults() -> None:
    s = make()
    assert not s.is_production
    assert s.cors_origins == ["http://localhost:3000"]


def test_production_rejects_default_jwt_secret() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        make(env="production", web_origin="https://www.vpd.test")


def test_production_rejects_short_jwt_secret() -> None:
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        make(env="production", jwt_secret="short", web_origin="https://www.vpd.test")


def test_production_rejects_http_origin() -> None:
    with pytest.raises(ValidationError, match="WEB_ORIGIN"):
        make(env="production", jwt_secret=STRONG_SECRET, web_origin="http://www.vpd.test")


def test_production_accepts_strong_config() -> None:
    s = make(
        env="production",
        jwt_secret=STRONG_SECRET,
        web_origin="https://www.vpd.test,https://vpd.test",
        database_url=PROD_DATABASE_URL,
    )
    assert s.is_production


def production(**overrides: str) -> Settings:
    values = {
        "env": "production",
        "jwt_secret": STRONG_SECRET,
        "web_origin": "https://www.vpd.test",
        "database_url": PROD_DATABASE_URL,
    }
    return make(**{**values, **overrides})


def test_production_rejects_default_database_url() -> None:
    with pytest.raises(ValidationError, match="DATABASE_URL"):
        production(database_url=DEFAULT_DATABASE_URL)
    with pytest.raises(ValidationError, match="DATABASE_URL"):
        make(env="production", jwt_secret=STRONG_SECRET, web_origin="https://www.vpd.test")


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"])
def test_production_hides_api_docs(path: str) -> None:
    r = TestClient(create_app(production())).get(path)
    assert r.status_code == 404
    assert r.json() == {"detail": "Nuk u gjet.", "code": "not_found"}


def test_development_serves_api_docs() -> None:
    c = TestClient(create_app(make()))
    assert c.get("/openapi.json").status_code == 200
    assert c.get("/docs").status_code == 200
    assert c.get("/redoc").status_code == 200


def test_create_app_uses_given_origins() -> None:
    c = TestClient(create_app(production(web_origin="https://shop.vpd.test")))
    r = c.get("/api/v1/health", headers={"Origin": "https://shop.vpd.test"})
    assert r.headers["access-control-allow-origin"] == "https://shop.vpd.test"
