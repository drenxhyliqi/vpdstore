"""Small HTTP helpers shared by routers: public cache headers and the contract's error body."""

from fastapi import Response
from fastapi.responses import JSONResponse

PUBLIC_CACHE_CONTROL = "public, max-age=60"


def public_cache(response: Response) -> None:
    """Router dependency: successful public GET responses may be cached for 60 s.

    Error responses returned directly (e.g. `error_response`) do not get the header.
    """
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL


def error_response(status_code: int, detail: str, code: str) -> JSONResponse:
    """`{ "detail": str, "code": str }` as defined in docs/api-contract.md."""
    return JSONResponse(status_code=status_code, content={"detail": detail, "code": code})


def not_found(detail: str = "Nuk u gjet.") -> JSONResponse:
    return error_response(404, detail, "not_found")
