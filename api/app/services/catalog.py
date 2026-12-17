"""Catalogue read logic: visibility, the sale rule, listing, detail, home, suggest, public settings.

Visibility: a product is shown when it is active and its category is *visible* (active, with every
ancestor active). Categories are a small table, so each request loads them once
(`load_category_index`) and filters products with `category_id IN (...)`.

The sale rule lives here and nowhere else: `sale_active_clause` (SQL) and `current_sale_price`
(Python, same rule) — a sale is active when `sale_price_cents` is set and
`sale_starts_at <= now < sale_ends_at`, a null bound being open.
"""

import logging
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Annotated, Any

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import ColumnElement, Float, and_, case, cast, func, or_, select
from sqlalchemy.orm import Session, load_only, selectinload

from app.core.errors import not_found
from app.models import Banner, Category, Product, ProductImage, Setting
from app.schemas.catalog import (
    BannerOut,
    CategoryNode,
    CategoryRef,
    HomeOut,
    ProductCard,
    ProductDetail,
    ProductImageOut,
    ProductSlug,
    ProductSort,
    PublicSettings,
    SuggestOut,
)
from app.services import search

log = logging.getLogger(__name__)

HOME_LIST_LIMIT = 12
RELATED_LIMIT = 8
SUGGEST_PRODUCTS = 6
SUGGEST_CATEGORIES = 5

# Columns a card needs; list queries load only these (descriptions can be long).
CARD_COLUMNS = (
    Product.id,
    Product.slug,
    Product.name,
    Product.price_cents,
    Product.sale_price_cents,
    Product.sale_starts_at,
    Product.sale_ends_at,
    Product.stock_qty,
)


def get_now() -> datetime:
    """FastAPI dependency for "now", so tests can pin the clock at sale-window edges."""
    return datetime.now(UTC)


# --- Sale rule ------------------------------------------------------------------------------------


def sale_active_clause(now: datetime) -> ColumnElement[bool]:
    return and_(
        Product.sale_price_cents.is_not(None),
        or_(Product.sale_starts_at.is_(None), Product.sale_starts_at <= now),
        or_(Product.sale_ends_at.is_(None), Product.sale_ends_at > now),
    )


def current_sale_price(product: Product, now: datetime) -> int | None:
    """The sale price if the sale is active at `now`, else None. Mirrors `sale_active_clause`."""
    if product.sale_price_cents is None:
        return None
    if product.sale_starts_at is not None and now < product.sale_starts_at:
        return None
    if product.sale_ends_at is not None and now >= product.sale_ends_at:
        return None
    return product.sale_price_cents


def effective_price_expr(now: datetime) -> ColumnElement[int]:
    return case((sale_active_clause(now), Product.sale_price_cents), else_=Product.price_cents)


def discount_ratio_expr(now: datetime) -> ColumnElement[float]:
    saved = cast(Product.price_cents - Product.sale_price_cents, Float) / Product.price_cents
    return case((sale_active_clause(now), saved), else_=0.0)


# --- Categories -----------------------------------------------------------------------------------


@dataclass
class CategoryIndex:
    """All categories, with the visible subset as a tree. Built from one query."""

    by_id: dict[int, Category]
    children: dict[int | None, list[int]] = field(default_factory=dict)  # visible only, in order
    visible_ids: set[int] = field(default_factory=set)

    @classmethod
    def build(cls, categories: Sequence[Category]) -> "CategoryIndex":
        index = cls(by_id={c.id: c for c in categories})
        raw_children: dict[int | None, list[Category]] = defaultdict(list)
        for c in categories:  # already sorted by sort_order, name, id
            raw_children[c.parent_id].append(c)
        stack: list[int | None] = [None]
        while stack:
            parent = stack.pop()
            for child in raw_children.get(parent, []):
                if child.is_active and child.id not in index.visible_ids:
                    index.visible_ids.add(child.id)
                    index.children.setdefault(parent, []).append(child.id)
                    stack.append(child.id)
        return index

    def visible_by_slug(self, slug: str) -> Category | None:
        return next(
            (self.by_id[cid] for cid in self.visible_ids if self.by_id[cid].slug == slug), None
        )

    def subtree_ids(self, category_id: int) -> list[int]:
        ids, stack = [], [category_id]
        while stack:
            cid = stack.pop()
            ids.append(cid)
            stack.extend(self.children.get(cid, []))
        return ids

    def breadcrumbs(self, category_id: int) -> list[CategoryRef]:
        trail: list[CategoryRef] = []
        current: int | None = category_id
        while current is not None:
            c = self.by_id[current]
            trail.append(CategoryRef(slug=c.slug, name=c.name))
            current = c.parent_id
        return trail[::-1]

    def node(self, category_id: int) -> CategoryNode:
        c = self.by_id[category_id]
        return CategoryNode(
            id=c.id,
            slug=c.slug,
            name=c.name,
            image_url=c.image_url,
            icon=c.icon,  # type: ignore[arg-type]  # CHECK constraint keeps it in the Literal set
            blurb=c.blurb,
            children=[self.node(cid) for cid in self.children.get(category_id, [])],
        )

    def tree(self) -> list[CategoryNode]:
        return [self.node(cid) for cid in self.children.get(None, [])]


def load_category_index(db: Session) -> CategoryIndex:
    rows = db.scalars(select(Category).order_by(Category.sort_order, Category.name, Category.id))
    return CategoryIndex.build(rows.all())


def _visible(index: CategoryIndex) -> list[ColumnElement[bool]]:
    """Active products whose category is visible, written as `category_id NOT IN (hidden ids)`.

    Hidden categories are few (usually none), so this list stays short and the planner sees it as
    unselective: it keeps using the search/sort indexes instead of scanning by category id.
    `category_id` is NOT NULL, so NOT IN is safe.
    """
    hidden = sorted(index.by_id.keys() - index.visible_ids)
    if not hidden:
        return [Product.is_active.is_(True)]
    return [Product.is_active.is_(True), Product.category_id.not_in(hidden)]


# --- Cards ----------------------------------------------------------------------------------------


def load_card_images(db: Session, product_ids: Iterable[int]) -> dict[int, list[str]]:
    """First two image URLs per product, in one query (window function), for any number of products."""
    ids = list(set(product_ids))
    if not ids:
        return {}
    rn = (
        func.row_number()
        .over(
            partition_by=ProductImage.product_id,
            order_by=(ProductImage.sort_order, ProductImage.id),
        )
        .label("rn")
    )
    ranked = (
        select(ProductImage.product_id, ProductImage.url, rn)
        .where(ProductImage.product_id.in_(ids))
        .subquery()
    )
    rows = db.execute(
        select(ranked.c.product_id, ranked.c.url)
        .where(ranked.c.rn <= 2)
        .order_by(ranked.c.product_id, ranked.c.rn)
    )
    images: dict[int, list[str]] = defaultdict(list)
    for product_id, url in rows:
        images[product_id].append(url)
    return images


def to_card(product: Product, image_urls: Sequence[str], now: datetime) -> ProductCard:
    return ProductCard(
        id=product.id,
        slug=product.slug,
        name=product.name,
        price_cents=product.price_cents,
        sale_price_cents=current_sale_price(product, now),
        in_stock=product.stock_qty > 0,
        image_url=image_urls[0] if image_urls else None,
        image_url_2=image_urls[1] if len(image_urls) > 1 else None,
    )


def _cards(db: Session, products: Sequence[Product], now: datetime) -> list[ProductCard]:
    images = load_card_images(db, (p.id for p in products))
    return [to_card(p, images.get(p.id, []), now) for p in products]


def _card_select():
    return select(Product).options(load_only(*CARD_COLUMNS))


# --- Product list ---------------------------------------------------------------------------------


@dataclass
class ProductQuery:
    category: str | None = None
    q: str | None = None
    on_sale: bool = False
    in_stock: bool = False
    brand: str | None = None
    min_price: int | None = None
    max_price: int | None = None
    sort: ProductSort = "newest"
    page: int = 1
    page_size: int = 24


def _order_by(sort: ProductSort, now: datetime, q: str = "") -> list[Any]:
    """`q` is the cleaned search query; `relevance` without it falls back to `newest`."""
    match sort:
        case "price_asc":
            return [effective_price_expr(now).asc(), Product.id.asc()]
        case "price_desc":
            return [effective_price_expr(now).desc(), Product.id.desc()]
        case "best_selling":
            return [Product.sold_count.desc(), Product.id.desc()]
        case "discount":
            return [discount_ratio_expr(now).desc(), Product.id.desc()]
        case "relevance" if q:
            return [*search.name_rank(Product.name, q), Product.id.desc()]
        case _:  # newest, and relevance without q
            return [Product.created_at.desc(), Product.id.desc()]


def list_products(db: Session, params: ProductQuery, now: datetime) -> tuple[list[ProductCard], int]:
    """Raises `not_found` when `params.category` is not a visible category slug."""
    index = load_category_index(db)
    filters = _visible(index)

    if params.category:
        category = index.visible_by_slug(params.category)
        if category is None:
            raise not_found("Kategoria nuk u gjet.")
        filters.append(Product.category_id.in_(index.subtree_ids(category.id)))

    q = search.clean_query(params.q)
    if q:
        # lower(sku) = lower(:q) is the exact expression of ix_products_sku_lower (migration 0004), so
        # the planner can BitmapOr it with the name GIN index instead of scanning the table.
        filters.append(
            or_(search.name_match(Product.name, q), func.lower(Product.sku) == func.lower(q))
        )
    if params.on_sale:
        filters.append(sale_active_clause(now))
    if params.in_stock:
        filters.append(Product.stock_qty > 0)
    if params.brand and params.brand.strip():
        filters.append(func.lower(Product.brand) == params.brand.strip().lower())
    if params.min_price is not None:
        filters.append(effective_price_expr(now) >= params.min_price)
    if params.max_price is not None:
        filters.append(effective_price_expr(now) <= params.max_price)

    order = _order_by(params.sort, now, q)

    offset = (params.page - 1) * params.page_size
    products = db.scalars(
        _card_select().where(*filters).order_by(*order).offset(offset).limit(params.page_size)
    ).all()

    if offset == 0 and len(products) < params.page_size:
        total = len(products)  # the whole result fits on page 1, no COUNT needed
    else:
        total = db.scalar(select(func.count()).select_from(Product).where(*filters)) or 0

    return _cards(db, products, now), total


def list_product_slugs(db: Session) -> list[ProductSlug]:
    index = load_category_index(db)
    rows = db.execute(
        select(Product.slug, Product.updated_at).where(*_visible(index)).order_by(Product.id)
    )
    return [ProductSlug(slug=slug, updated_at=updated_at) for slug, updated_at in rows]


# --- Product detail -------------------------------------------------------------------------------


def get_product_detail(db: Session, slug: str, now: datetime) -> ProductDetail | None:
    product = db.scalar(
        select(Product)
        .options(selectinload(Product.images))
        .where(Product.slug == slug, Product.is_active.is_(True))
    )
    if product is None:
        return None
    index = load_category_index(db)
    if product.category_id not in index.visible_ids:
        return None

    related = db.scalars(
        _card_select()
        .where(*_visible(index), Product.category_id == product.category_id, Product.id != product.id)
        .order_by(Product.sold_count.desc(), Product.created_at.desc(), Product.id.desc())
        .limit(RELATED_LIMIT)
    ).all()

    card = to_card(product, [img.url for img in product.images[:2]], now)
    sale_price = card.sale_price_cents
    category = index.by_id[product.category_id]
    return ProductDetail(
        **card.model_dump(),
        sku=product.sku,
        category=CategoryRef(slug=category.slug, name=category.name),
        breadcrumbs=index.breadcrumbs(category.id),
        brand=product.brand,
        stock_qty=product.stock_qty,
        short_description=product.short_description,
        description=product.description,
        features=list(product.features or []),
        images=[ProductImageOut(url=img.url, alt=img.alt or None) for img in product.images],
        # Only meaningful while the sale runs; null otherwise so no countdown shows for a dead sale.
        sale_ends_at=product.sale_ends_at if sale_price is not None else None,
        related=_cards(db, related, now),
    )


# --- Home -----------------------------------------------------------------------------------------


def banner_active_clause(now: datetime) -> ColumnElement[bool]:
    return and_(
        Banner.is_active.is_(True),
        or_(Banner.starts_at.is_(None), Banner.starts_at <= now),
        or_(Banner.ends_at.is_(None), Banner.ends_at > now),
    )


def get_home(db: Session, now: datetime) -> HomeOut:
    """Six queries: banners, categories, three product lists, one images query for all cards."""
    banners = db.scalars(
        select(Banner)
        .where(banner_active_clause(now))
        .order_by(Banner.sort_order, Banner.id)
        .limit(HOME_LIST_LIMIT)
    ).all()
    index = load_category_index(db)
    visible = _visible(index)

    def top(*where: ColumnElement[bool], order: list[Any]) -> Sequence[Product]:
        stmt = _card_select().where(*visible, *where).order_by(*order).limit(HOME_LIST_LIMIT)
        return db.scalars(stmt).all()

    sale = top(sale_active_clause(now), order=_order_by("discount", now))
    newest = top(order=_order_by("newest", now))
    best = top(Product.sold_count > 0, order=_order_by("best_selling", now))

    images = load_card_images(db, (p.id for p in (*sale, *newest, *best)))

    def cards(products: Sequence[Product]) -> list[ProductCard]:
        return [to_card(p, images.get(p.id, []), now) for p in products]

    return HomeOut(
        banners=[BannerOut.model_validate(b) for b in banners],
        sale=cards(sale),
        newest=cards(newest),
        best_selling=cards(best),
        top_categories=index.tree()[:HOME_LIST_LIMIT],
    )


# --- Search suggest -------------------------------------------------------------------------------


def suggest(db: Session, raw_q: str | None, now: datetime) -> SuggestOut:
    q = search.clean_query(raw_q)
    if len(q) < search.SUGGEST_MIN_LENGTH:
        return SuggestOut(products=[], categories=[])
    index = load_category_index(db)

    products = db.scalars(
        _card_select()
        .where(*_visible(index), search.name_match(Product.name, q))
        .order_by(*search.name_rank(Product.name, q), Product.sold_count.desc(), Product.id.desc())
        .limit(SUGGEST_PRODUCTS)
    ).all()

    categories: list[CategoryRef] = []
    if index.visible_ids:
        rows = db.execute(
            select(Category.slug, Category.name)
            .where(Category.id.in_(sorted(index.visible_ids)), search.name_match(Category.name, q))
            .order_by(*search.name_rank(Category.name, q), Category.sort_order, Category.id)
            .limit(SUGGEST_CATEGORIES)
        )
        categories = [CategoryRef(slug=slug, name=name) for slug, name in rows]

    return SuggestOut(products=_cards(db, products, now), categories=categories)


# --- Public settings ------------------------------------------------------------------------------

# Kosovo municipalities (same list as web/lib/checkout.ts); used until an admin saves the setting.
DEFAULT_DELIVERY_CITIES = [
    "Prishtinë", "Prizren", "Pejë", "Gjakovë", "Ferizaj", "Gjilan", "Mitrovicë", "Podujevë",
    "Vushtrri", "Suharekë", "Rahovec", "Drenas", "Lipjan", "Malishevë", "Kamenicë", "Viti",
    "Deçan", "Istog", "Klinë", "Skënderaj", "Dragash", "Fushë Kosovë", "Kaçanik", "Shtime",
    "Obiliq", "Novobërdë", "Junik", "Mamushë", "Hani i Elezit", "Graçanicë", "Shtërpcë",
    "Ranillug", "Kllokot", "Partesh",
]  # fmt: skip

# Setting keys served by GET /settings/public, with the value used when a row is missing or invalid.
PUBLIC_SETTING_DEFAULTS: dict[str, Any] = {
    "phone": "",
    "email": None,
    "address": "",
    "delivery_fee_cents": 200,
    "free_delivery_threshold_cents": 5000,
    "delivery_cities": DEFAULT_DELIVERY_CITIES,
    "delivery_time_text": None,
    "announcement": None,
    "socials": {"facebook": None, "instagram": None, "tiktok": None},
}

# One validator per field (keeping its constraints, e.g. ge=0), so one bad row only resets itself.
_FIELD_ADAPTERS = {
    name: TypeAdapter(Annotated[info.annotation, info])
    for name, info in PublicSettings.model_fields.items()
}


def get_public_settings(db: Session) -> PublicSettings:
    stored = dict(
        db.execute(
            select(Setting.key, Setting.value).where(Setting.key.in_(PUBLIC_SETTING_DEFAULTS))
        ).all()
    )
    values: dict[str, Any] = {}
    for key, default in PUBLIC_SETTING_DEFAULTS.items():
        value = stored.get(key, default)
        if key == "socials" and isinstance(value, dict):
            value = {**default, **value}
        try:
            values[key] = _FIELD_ADAPTERS[key].validate_python(value)
        except ValidationError:
            log.warning("Setting %r has an invalid value; using the default", key)
            values[key] = default
    return PublicSettings.model_validate(values)
