from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET = "change-me"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: Literal["development", "test", "production"] = "development"
    database_url: str = "postgresql+psycopg://vpd:vpd@localhost:55432/vpd"
    # Comma-separated list of exact storefront origins allowed by CORS (with credentials), e.g.
    # "https://www.example.com,https://example.com". Never add Vercel preview URLs in production.
    web_origin: str = "http://localhost:3000"
    jwt_secret: str = DEFAULT_JWT_SECRET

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
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
