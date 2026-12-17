from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.http import not_found, public_cache
from app.schemas.catalog import Page, ProductCard, ProductDetail, ProductSlug, ProductSort
from app.services.catalog import (
    CategoryNotFound,
    ProductQuery,
    get_now,
    get_product_detail,
    list_product_slugs,
    list_products,
)

router = APIRouter(tags=["catalogue"], dependencies=[Depends(public_cache)])

Db = Annotated[Session, Depends(get_db)]
Now = Annotated[datetime, Depends(get_now)]
NOT_FOUND = {404: {"description": '`{ "detail": str, "code": "not_found" }`'}}


@router.get("/products", response_model=Page[ProductCard], responses=NOT_FOUND)
def products(
    db: Db,
    now: Now,
    category: Annotated[str | None, Query(max_length=140, description="Category slug; includes subcategories")] = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    on_sale: bool = False,
    in_stock: bool = False,
    brand: Annotated[str | None, Query(max_length=100)] = None,
    min_price: Annotated[int | None, Query(ge=0, description="Cents, on the price paid now")] = None,
    max_price: Annotated[int | None, Query(ge=0, description="Cents, on the price paid now")] = None,
    sort: ProductSort = "newest",
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=48)] = 24,
) -> Page[ProductCard] | JSONResponse:
    params = ProductQuery(
        category=category, q=q, on_sale=on_sale, in_stock=in_stock, brand=brand,
        min_price=min_price, max_price=max_price, sort=sort, page=page, page_size=page_size,
    )  # fmt: skip
    try:
        items, total = list_products(db, params, now)
    except CategoryNotFound:
        return not_found("Kategoria nuk u gjet.")
    return Page[ProductCard](items=items, total=total, page=page, page_size=page_size)


# Must stay above /products/{slug}.
@router.get("/products/slugs", response_model=list[ProductSlug])
def product_slugs(db: Db) -> list[ProductSlug]:
    return list_product_slugs(db)


@router.get("/products/{slug}", response_model=ProductDetail, responses=NOT_FOUND)
def product_detail(slug: str, db: Db, now: Now) -> ProductDetail | JSONResponse:
    detail = get_product_detail(db, slug, now)
    if detail is None:
        return not_found("Produkti nuk u gjet.")
    return detail
