"""Request body cap (docs/api-contract.md, "Request bodies are capped at 64 KiB").

`BodySizeLimitMiddleware` is pure ASGI and sits inside CORSMiddleware (added after
`register_error_handlers`, before CORS), so every 413 carries the CORS headers:

- `Content-Length` over the cap: answered at once with 413, the body is never read.
- No (or an understated) length, e.g. `Transfer-Encoding: chunked`: received bytes are counted and
  the read that crosses the cap raises `BodyTooLarge`, a Starlette `HTTPException(413)`. FastAPI
  re-raises HTTPExceptions from body parsing, so the shared handler in app.core.errors turns it into
  the same 413 body before any validation runs.

The 413 body is `{"detail": "Kërkesa është shumë e madhe.", "code": "bad_request"}`. The largest
legitimate body (an order with 50 lines and every text field at its maximum) is under 8 KiB.
"""

from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.errors import HTTP_STATUS_CODES

MAX_BODY_BYTES = 64 * 1024


class BodyTooLarge(StarletteHTTPException):
    def __init__(self) -> None:
        super().__init__(status_code=413)


def body_too_large_response() -> JSONResponse:
    code, detail = HTTP_STATUS_CODES[413]
    return JSONResponse(status_code=413, content={"detail": detail, "code": code})


def _declared_length(scope: Scope) -> int | None:
    for name, value in scope.get("headers", ()):
        if name == b"content-length":
            try:
                return int(value)
            except ValueError:
                return None  # the server rejects malformed lengths before we see them
    return None


class BodySizeLimitMiddleware:
    def __init__(self, app: ASGIApp, max_bytes: int = MAX_BODY_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        declared = _declared_length(scope)
        if declared is not None and declared > self.max_bytes:
            await body_too_large_response()(scope, receive, send)
            return

        received = 0
        started = False

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    raise BodyTooLarge()
            return message

        async def send_wrapper(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, send_wrapper)
        except BodyTooLarge:
            # In create_app() the HTTPException handler inside answers first; this keeps the
            # middleware correct on its own (e.g. wrapping an app without that handler).
            if started:
                raise
            await body_too_large_response()(scope, receive, send)
