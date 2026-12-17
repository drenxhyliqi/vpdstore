from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.http import public_cache
from app.schemas.catalog import PublicSettings
from app.services.catalog import get_public_settings

router = APIRouter(tags=["settings"], dependencies=[Depends(public_cache)])


@router.get("/settings/public", response_model=PublicSettings)
def public_settings(db: Annotated[Session, Depends(get_db)]) -> PublicSettings:
    return get_public_settings(db)
