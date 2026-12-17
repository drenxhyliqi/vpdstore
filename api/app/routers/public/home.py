from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.http import public_cache
from app.schemas.catalog import HomeOut
from app.services.catalog import get_home, get_now

router = APIRouter(tags=["catalogue"], dependencies=[Depends(public_cache)])


@router.get("/home", response_model=HomeOut)
def home(
    db: Annotated[Session, Depends(get_db)], now: Annotated[datetime, Depends(get_now)]
) -> HomeOut:
    return get_home(db, now)
