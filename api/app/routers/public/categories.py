from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.http import public_cache
from app.schemas.catalog import CategoryNode
from app.services.catalog import load_category_index

router = APIRouter(tags=["catalogue"], dependencies=[Depends(public_cache)])


@router.get("/categories", response_model=list[CategoryNode])
def categories(db: Annotated[Session, Depends(get_db)]) -> list[CategoryNode]:
    """Active category tree (a category is hidden when it or any ancestor is inactive)."""
    return load_category_index(db).tree()
