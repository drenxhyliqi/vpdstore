"""The one way to return an error: raise `ApiError`; `register_error_handlers` turns it into the
contract body `{ "detail", "code", "extra"? }` (docs/api-contract.md, "Errors").

    raise not_found("Produkti nuk u gjet.")
    raise ApiError(409, "out_of_stock", "Disa produkte nuk janë më në stok.", extra={"product_ids": [3, 7]})
    raise ApiError(429, "rate_limited", "Shumë kërkesa. Provoni pas pak.", retry_after=60)

Routers and services never build error `JSONResponse`s by hand. Error responses never carry the
public `Cache-Control` header: the handler builds a fresh response, so headers set on the
injected `Response` by `public_cache` are dropped.

422 validation errors keep FastAPI's shape, `{"detail": [{"type", "loc", "msg"}, ...]}`, but never
echo the client's `input` or `ctx` (personal data, and values such as NaN, inf, lone surrogates or
deeply nested arrays that cannot be JSON-encoded and used to turn the 422 into a 500). A body that
cannot be decoded at all (too deep for `json`, invalid UTF-8) is a 422 `json_invalid` as well.

Starlette's own errors (unknown route, wrong method) get the same body, see `HTTP_STATUS_CODES`.

Unhandled exceptions are caught by `CatchAllMiddleware`, not by an `Exception` handler: Starlette
runs `Exception` handlers in `ServerErrorMiddleware`, *outside* `CORSMiddleware`, so the browser
could not read the 500 body. `register_error_handlers` must run before `CORSMiddleware` is added
(middleware added later wraps it), which `app.main.create_app` does.
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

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


# Starlette/FastAPI `HTTPException` status -> (code, Albanian detail). Only codes from the contract
# table (413 is `bad_request` with its own detail, see app.core.body_limit). Any other 4xx (400,
# 415, ...) becomes `bad_request` with its own status kept; any 5xx becomes `internal_error`.
HTTP_STATUS_CODES: dict[int, tuple[str, str]] = {
    401: ("unauthorized", "Duhet të identifikoheni."),
    403: ("forbidden", "Nuk keni leje për këtë veprim."),
    404: ("not_found", "Nuk u gjet."),
    405: ("method_not_allowed", "Kjo metodë nuk lejohet."),
    413: ("bad_request", "Kërkesa është shumë e madhe."),
    429: ("rate_limited", "Shumë kërkesa. Provoni pas pak."),
}
BAD_REQUEST = ("bad_request", "Kërkesa nuk është e vlefshme.")
INTERNAL_ERROR = ("internal_error", INTERNAL_ERROR_DETAIL)


def _code_for_status(status_code: int) -> tuple[str, str]:
    if status_code in HTTP_STATUS_CODES:
        return HTTP_STATUS_CODES[status_code]
    return BAD_REQUEST if 400 <= status_code < 500 else INTERNAL_ERROR


# At most this many items in a 422 `detail`: a 64 KiB body of unknown keys would otherwise get one
# item per key back. Checkout only needs the first error per field.
MAX_VALIDATION_ERRORS = 50


def _safe_text(value: object) -> str:
    """`str(value)` that is always valid UTF-8 (lone surrogates become `?`)."""
    return str(value).encode("utf-8", "replace").decode("utf-8")


def _safe_loc_part(part: object) -> str | int:
    if isinstance(part, int) and not isinstance(part, bool):
        return part
    return _safe_text(part)


def validation_error_items(errors: Any) -> list[dict[str, Any]]:
    """`{type, loc, msg}` per error, strings and ints only. Drops `input`, `ctx` and `url`."""
    return [
        {
            "type": _safe_text(error.get("type", "value_error")),
            "loc": [_safe_loc_part(part) for part in error.get("loc", ())],
            "msg": _safe_text(error.get("msg", "")),
        }
        for error in list(errors)[:MAX_VALIDATION_ERRORS]
    ]


def validation_error_response(errors: Any) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": validation_error_items(errors)})


async def _validation_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    return validation_error_response(exc.errors())


# FastAPI turns any non-JSONDecodeError raised while decoding a JSON body (RecursionError for very
# deep nesting, UnicodeDecodeError for invalid UTF-8) into a bare 400 `from` that error.
_BODY_DECODE_ERRORS = (RecursionError, ValueError)
JSON_INVALID_ERROR = {"type": "json_invalid", "loc": ("body",), "msg": "JSON decode error"}


async def _http_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    if exc.status_code == 400 and isinstance(exc.__cause__, _BODY_DECODE_ERRORS):
        return validation_error_response([JSON_INVALID_ERROR])
    code, detail = _code_for_status(exc.status_code)
    # exc.headers keeps e.g. `Allow` on a 405.
    return JSONResponse(
        status_code=exc.status_code, content={"detail": detail, "code": code}, headers=exc.headers
    )


def internal_error_response() -> JSONResponse:
    return JSONResponse(
        status_code=500, content={"detail": INTERNAL_ERROR_DETAIL, "code": "internal_error"}
    )


class CatchAllMiddleware:
    """Turns an unhandled exception into the contract's 500 body, logged once with the traceback.

    Pure ASGI (no BaseHTTPMiddleware), sitting inside CORSMiddleware so the 500 carries the CORS
    headers. If the response had already started, nothing can be sent: re-raise.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def send_wrapper(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception as exc:
            if started:
                raise
            logger.error(
                "Unhandled error on %s %s", scope.get("method"), scope.get("path"), exc_info=exc
            )
            await internal_error_response()(scope, receive, send)


def register_error_handlers(app: FastAPI) -> None:
    """Call before adding CORSMiddleware, so CORS wraps `CatchAllMiddleware`."""
    app.add_exception_handler(ApiError, _api_error_handler)
    app.add_exception_handler(RequestValidationError, _validation_error_handler)
    app.add_exception_handler(StarletteHTTPException, _http_exception_handler)
    app.add_middleware(CatchAllMiddleware)
