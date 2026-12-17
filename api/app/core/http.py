"""Public cache header for catalogue GETs. Errors live in `app.core.errors`."""

from fastapi import Response

PUBLIC_CACHE_CONTROL = "public, max-age=60"


def public_cache(response: Response) -> None:
    """Router dependency: successful public GET responses may be cached for 60 s.

    Raised `ApiError`s become fresh responses without this header.
    """
    response.headers["Cache-Control"] = PUBLIC_CACHE_CONTROL
