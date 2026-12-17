from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    false,
    func,
    text,
    true,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.core.inputs import SLUG_SQL_PATTERN
from app.models.category import Category


class Product(Base):
    """A sellable item.

    `stock_qty` is a plain integer column: commerce locks rows with
    `select(Product).where(Product.id.in_(ids)).with_for_update()` and decrements it in the same
    transaction. Whether a sale is active is decided only in `app.services.catalog`.
    """

    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("price_cents > 0", name="price_positive"),
        CheckConstraint(
            "sale_price_cents IS NULL OR (sale_price_cents > 0 AND sale_price_cents < price_cents)",
            name="sale_price_valid",
        ),
        CheckConstraint("stock_qty >= 0", name="stock_non_negative"),
        CheckConstraint("sold_count >= 0", name="sold_count_non_negative"),
        CheckConstraint(
            "sale_starts_at IS NULL OR sale_ends_at IS NULL OR sale_ends_at > sale_starts_at",
            name="sale_window_order",
        ),
        CheckConstraint("jsonb_typeof(features) = 'array'", name="features_is_array"),
        # Slugs end up in URLs and cache tags (`product:<slug>`); migration 0004.
        CheckConstraint(f"slug ~ '{SLUG_SQL_PATTERN}'", name="slug_format"),
        # Listing orders, restricted to what the storefront can show.
        Index(
            "ix_products_active_newest",
            text("created_at DESC"),
            text("id DESC"),
            postgresql_where=text("is_active"),
        ),
        Index(
            "ix_products_active_best_selling",
            text("sold_count DESC"),
            text("id DESC"),
            postgresql_where=text("is_active"),
        ),
        # ix_products_name_search (GIN trigram on f_unaccent(lower(name))) lives in migration 0002,
        # ix_products_sku_lower (btree on lower(sku), for `q` = SKU) in migration 0004.
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    slug: Mapped[str] = mapped_column(String(220), unique=True)
    sku: Mapped[str] = mapped_column(String(64), unique=True)
    short_description: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    features: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb")
    )
    category_id: Mapped[int] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"), index=True
    )
    brand: Mapped[str | None] = mapped_column(String(100))
    price_cents: Mapped[int]
    sale_price_cents: Mapped[int | None]
    sale_starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sale_ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    stock_qty: Mapped[int] = mapped_column(default=0, server_default="0")
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
    is_featured: Mapped[bool] = mapped_column(default=False, server_default=false())
    sold_count: Mapped[int] = mapped_column(default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    category: Mapped[Category] = relationship(lazy="raise")
    images: Mapped[list["ProductImage"]] = relationship(
        back_populates="product",
        order_by="(ProductImage.sort_order, ProductImage.id)",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )


class ProductImage(Base):
    __tablename__ = "product_images"
    __table_args__ = (Index("ix_product_images_product_sort", "product_id", "sort_order", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"))
    url: Mapped[str] = mapped_column(String(500))
    # Null for the dev seed's local files; set for Cloudinary uploads.
    cloudinary_public_id: Mapped[str | None] = mapped_column(String(255))
    alt: Mapped[str | None] = mapped_column(String(200))
    sort_order: Mapped[int] = mapped_column(default=0, server_default="0")

    product: Mapped[Product] = relationship(back_populates="images", lazy="raise")
