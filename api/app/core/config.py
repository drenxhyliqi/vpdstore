import logging
from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET = "change-me"
# The docker-compose dev database. Production must set its own DATABASE_URL.
DEFAULT_DATABASE_URL = "postgresql+psycopg://vpd:vpd@localhost:55432/vpd"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: Literal["development", "test", "production"] = "development"
    database_url: str = DEFAULT_DATABASE_URL
    # Comma-separated list of exact storefront origins allowed by CORS (with credentials), e.g.
    # "https://www.example.com,https://example.com". Never add Vercel preview URLs in production.
    web_origin: str = "http://localhost:3000"
    jwt_secret: str = DEFAULT_JWT_SECRET
    # Reverse proxies in front of the API that append to X-Forwarded-For (e.g. 1 behind the host's
    # load balancer). 0 = no proxy: the client IP is the socket peer and X-Forwarded-For is ignored.
    # Never set it higher than the real number of proxies: clients could then spoof their IP.
    trusted_proxy_hops: int = Field(default=0, ge=0, le=5)
    # Transactional email (app.services.email). No key (or an empty one) = emails disabled: each
    # order logs one info line and nothing is sent. Production starts without it, with a warning.
    resend_api_key: SecretStr | None = None
    # Must be on a domain verified in Resend. The only source of the From header.
    email_from: str = "VPD Store <porosi@localhost>"
    # Fallback for the store's new-order alert; the private `store_notify_email` setting wins.
    store_notify_email: str | None = None

    @property
    def is_production(self) -> bool:
        return self.env == "production"

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.web_origin.split(",") if o.strip()]

    @model_validator(mode="after")
    def _check_production(self) -> "Settings":
        if self.is_production:
            if self.jwt_secret == DEFAULT_JWT_SECRET or len(self.jwt_secret) < 32:
                raise ValueError("JWT_SECRET must be a random value of 32+ characters in production")
            insecure = [o for o in self.cors_origins if not o.startswith("https://")]
            if insecure or not self.cors_origins:
                raise ValueError("WEB_ORIGIN must list only https:// origins in production")
            if self.database_url == DEFAULT_DATABASE_URL:
                raise ValueError("DATABASE_URL must be set to the production database in production")
            if not self.emails_enabled:
                logging.getLogger(__name__).warning(
                    "RESEND_API_KEY is not set: order emails are disabled"
                )
        return self

    @property
    def emails_enabled(self) -> bool:
        return bool(self.resend_api_key and self.resend_api_key.get_secret_value().strip())


@lru_cache
def get_settings() -> Settings:
    from app.core.logging import configure_logging

    # Before Settings(): its production warning must already go through the app log handler.
    configure_logging()
    return Settings()
