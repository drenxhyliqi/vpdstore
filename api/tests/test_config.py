import pytest
from pydantic import ValidationError

from app.core.config import Settings

STRONG_SECRET = "x" * 40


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
    )
    assert s.is_production
