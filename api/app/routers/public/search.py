from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.http import public_cache
from app.core.inputs import text_query
from app.schemas.catalog import SuggestOut
from app.services.catalog import get_now, suggest

router = APIRouter(tags=["catalogue"], dependencies=[Depends(public_cache)])


@router.get("/search/suggest", response_model=SuggestOut)
def search_suggest(
    db: Annotated[Session, Depends(get_db)],
    now: Annotated[datetime, Depends(get_now)],
    q: Annotated[str, text_query(200)] = "",
) -> SuggestOut:
    """Typeahead: up to 6 products and 5 categories; empty lists below 2 characters."""
    return suggest(db, q, now)
