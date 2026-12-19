from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.body_limit import BodySizeLimitMiddleware
from app.core.config import Settings, get_settings
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.routers.public import health
from app.routers.public import categories, home, products, search, settings as settings_router
from app.routers.public import cart, orders

API_PREFIX = "/api/v1"
# docs/api-contract.md v1.6, "CORS". Nothing else.
CORS_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
CORS_HEADERS = ["Content-Type", "Idempotency-Key", "X-Requested-With"]


def create_app(settings: Settings | None = None) -> FastAPI:
    configure_logging()
    settings = settings or get_settings()
    # /docs, /redoc and /openapi.json only outside production (they would list admin routes).
    docs = not settings.is_production
    app = FastAPI(
        title="VPD Store API",
        version="0.1.0",
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )
    # Before CORSMiddleware: its catch-all 500 middleware must sit inside CORS.
    register_error_handlers(app)
    app.add_middleware(BodySizeLimitMiddleware)  # 413 over 64 KiB; inside CORS, like CatchAll
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=CORS_METHODS,
        allow_headers=CORS_HEADERS,
        # Browsers hide non-safelisted response headers cross-origin; checkout reads this on 429.
        expose_headers=["Retry-After"],
    )
    app.include_router(health.router, prefix=API_PREFIX)
    app.include_router(categories.router, prefix=API_PREFIX)
    app.include_router(products.router, prefix=API_PREFIX)
    app.include_router(home.router, prefix=API_PREFIX)
    app.include_router(search.router, prefix=API_PREFIX)
    app.include_router(settings_router.router, prefix=API_PREFIX)
    app.include_router(cart.router, prefix=API_PREFIX)
    app.include_router(orders.router, prefix=API_PREFIX)
    return app


app = create_app()
