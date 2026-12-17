from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.errors import not_found
from app.core.http import public_cache
from app.core.inputs import (
    CATEGORY_SLUG_MAX_LENGTH,
    is_valid_slug,
    page_query,
    price_query,
    text_query,
)
from app.schemas.catalog import Page, ProductCard, ProductDetail, ProductSlug, ProductSort
from app.services.catalog import (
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
    category: Annotated[str | None, text_query(CATEGORY_SLUG_MAX_LENGTH, description="Category slug; includes subcategories")] = None,
    q: Annotated[str | None, text_query(200)] = None,
    on_sale: bool = False,
    in_stock: bool = False,
    brand: Annotated[str | None, text_query(100)] = None,
    min_price: Annotated[int | None, price_query(description="Cents, on the price paid now")] = None,
    max_price: Annotated[int | None, price_query(description="Cents, on the price paid now")] = None,
    sort: ProductSort = "newest",
    page: Annotated[int, page_query()] = 1,
    page_size: Annotated[int, Query(ge=1, le=48)] = 24,
) -> Page[ProductCard]:
    params = ProductQuery(
        category=category, q=q, on_sale=on_sale, in_stock=in_stock, brand=brand,
        min_price=min_price, max_price=max_price, sort=sort, page=page, page_size=page_size,
    )  # fmt: skip
    items, total = list_products(db, params, now)
    return Page[ProductCard](items=items, total=total, page=page, page_size=page_size)


# Must stay above /products/{slug}.
@router.get("/products/slugs", response_model=list[ProductSlug])
def product_slugs(db: Db) -> list[ProductSlug]:
    return list_product_slugs(db)


@router.get("/products/{slug}", response_model=ProductDetail, responses=NOT_FOUND)
def product_detail(slug: str, db: Db, now: Now) -> ProductDetail:
    # A malformed slug (NUL bytes, uppercase, too long, ...) can't exist: 404 without a query.
    detail = get_product_detail(db, slug, now) if is_valid_slug(slug) else None
    if detail is None:
        raise not_found("Produkti nuk u gjet.")
    return detail
