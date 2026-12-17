"""The one way to return an error: raise `ApiError`; `register_error_handlers` turns it into the
contract body `{ "detail", "code", "extra"? }` (docs/api-contract.md, "Errors").

    raise not_found("Produkti nuk u gjet.")
    raise ApiError(409, "out_of_stock", "Disa produkte nuk janë më në stok.", extra={"product_ids": [3, 7]})
    raise ApiError(429, "rate_limited", "Shumë kërkesa. Provoni pas pak.", retry_after=60)

Routers and services never build error `JSONResponse`s by hand. Error responses never carry the
public `Cache-Control` header: the handler builds a fresh response, so headers set on the
injected `Response` by `public_cache` are dropped. 422 validation errors keep FastAPI's default.
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

logger = logging.getLogger("app.errors")

INTERNAL_ERROR_DETAIL = "Ndodhi një gabim. Provoni përsëri."


class ApiError(Exception):
    """An expected error with a code from the contract's code table.

    `detail` is Albanian and safe to show the customer. `extra` is sent only when the code defines
    it. `retry_after` (seconds) becomes a `Retry-After` header.
    """

    def __init__(
        self,
        status_code: int,
        code: str,
        detail: str,
        extra: dict[str, Any] | None = None,
        *,
        retry_after: int | None = None,
    ) -> None:
        super().__init__(f"{status_code} {code}: {detail}")
        self.status_code = status_code
        self.code = code
        self.detail = detail
        self.extra = extra
        self.retry_after = retry_after

    def body(self) -> dict[str, Any]:
        body: dict[str, Any] = {"detail": self.detail, "code": self.code}
        if self.extra is not None:
            body["extra"] = self.extra
        return body


def not_found(detail: str = "Nuk u gjet.") -> ApiError:
    return ApiError(404, "not_found", detail)


async def _api_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ApiError)
    headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after is not None else None
    return JSONResponse(status_code=exc.status_code, content=exc.body(), headers=headers)


async def _unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
    return JSONResponse(
        status_code=500, content={"detail": INTERNAL_ERROR_DETAIL, "code": "internal_error"}
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ApiError, _api_error_handler)
    app.add_exception_handler(Exception, _unhandled_error_handler)
