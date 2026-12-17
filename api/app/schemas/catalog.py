"""Catalogue response shapes (docs/api-contract.md v1.2, "Catalogue"). Keys must match exactly."""

from datetime import UTC, datetime
from typing import Annotated, Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, StringConstraints

from app.core.inputs import CATEGORY_SLUG_MAX_LENGTH, SLUG_MAX_LENGTH, SLUG_PATTERN


def _utc_iso(value: datetime) -> str:
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


# ISO 8601 UTC with a `Z` suffix, e.g. "2026-12-31T22:59:59Z".
UtcDateTime = Annotated[datetime, PlainSerializer(_utc_iso, return_type=str, when_used="json")]

CategoryIconName = Literal["kitchen", "home", "garden", "decor", "care", "appliances"]
BannerLayout = Literal["image", "scene", "promo"]
BannerTone = Literal["red", "ink", "light"]
ProductSort = Literal["newest", "price_asc", "price_desc", "best_selling", "discount", "relevance"]

# Input types for admin forms (decision D4), kept next to the output shapes so both agree.
Feature = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
FeatureList = Annotated[list[Feature], Field(max_length=20)]
ShortDescription = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
# Slugs, same rule as the DB CHECK `slug_format`: products max 220, categories max 140.
SlugStr = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=SLUG_MAX_LENGTH, pattern=SLUG_PATTERN)
]
CategorySlugStr = Annotated[
    str, StringConstraints(strip_whitespace=True, max_length=CATEGORY_SLUG_MAX_LENGTH, pattern=SLUG_PATTERN)
]


class _Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ProductCard(_Out):
    id: int
    slug: str
    name: str
    price_cents: int
    sale_price_cents: int | None
    in_stock: bool
    image_url: str | None
    image_url_2: str | None


class CategoryRef(_Out):
    slug: str
    name: str


class ProductImageOut(_Out):
    url: str
    alt: str | None


class ProductDetail(ProductCard):
    sku: str
    category: CategoryRef
    breadcrumbs: list[CategoryRef]
    brand: str | None
    stock_qty: int
    short_description: str | None
    description: str
    features: list[str]
    images: list[ProductImageOut]
    sale_ends_at: UtcDateTime | None
    related: list[ProductCard]


class CategoryNode(_Out):
    id: int
    slug: str
    name: str
    image_url: str | None
    icon: CategoryIconName | None
    blurb: str | None
    children: list["CategoryNode"]


class ProductSlug(_Out):
    slug: str
    updated_at: UtcDateTime


T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class BannerOut(_Out):
    id: int
    layout: BannerLayout
    eyebrow: str | None
    title: str
    subtitle: str | None
    image_url: str | None
    image_url_mobile: str | None
    image_focus: str | None
    tone: BannerTone | None
    link_url: str | None
    button_text: str | None


class HomeOut(BaseModel):
    banners: list[BannerOut]
    sale: list[ProductCard]
    newest: list[ProductCard]
    best_selling: list[ProductCard]
    top_categories: list[CategoryNode]


class SuggestOut(BaseModel):
    products: list[ProductCard]
    categories: list[CategoryRef]


class Socials(BaseModel):
    facebook: str | None = None
    instagram: str | None = None
    tiktok: str | None = None


class PublicSettings(BaseModel):
    phone: str
    email: str | None
    address: str
    delivery_fee_cents: int = Field(ge=0)
    free_delivery_threshold_cents: int = Field(ge=0)
    delivery_cities: list[str]
    delivery_time_text: str | None
    announcement: str | None
    socials: Socials
