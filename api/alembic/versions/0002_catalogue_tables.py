"""Catalogue tables: categories, products, product images, settings, banners; accent-insensitive search.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-17

Search: `public.f_unaccent(text)` wraps `unaccent` as IMMUTABLE (the extension's own function is
only STABLE because its dictionary is looked up by name), so it can be used in an expression index.
Queries must use exactly `f_unaccent(lower(name))` to hit the GIN trigram indexes.
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE OR REPLACE FUNCTION public.f_unaccent(text) RETURNS text
        LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
        AS $func$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $func$
        """
    )

    op.create_table('categories',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=120), nullable=False),
    sa.Column('slug', sa.String(length=140), nullable=False),
    sa.Column('parent_id', sa.Integer(), nullable=True),
    sa.Column('image_url', sa.String(length=500), nullable=True),
    sa.Column('icon', sa.String(length=20), nullable=True),
    sa.Column('blurb', sa.String(length=200), nullable=True),
    sa.Column('sort_order', sa.Integer(), server_default='0', nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("icon IS NULL OR icon IN ('kitchen', 'home', 'garden', 'decor', 'care', 'appliances')", name=op.f('ck_categories_icon_allowed')),
    sa.CheckConstraint('parent_id IS NULL OR parent_id <> id', name=op.f('ck_categories_not_own_parent')),
    sa.ForeignKeyConstraint(['parent_id'], ['categories.id'], name=op.f('fk_categories_parent_id_categories'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_categories')),
    sa.UniqueConstraint('slug', name=op.f('uq_categories_slug'))
    )
    op.create_index(op.f('ix_categories_parent_id'), 'categories', ['parent_id'], unique=False)

    op.create_table('products',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=200), nullable=False),
    sa.Column('slug', sa.String(length=220), nullable=False),
    sa.Column('sku', sa.String(length=64), nullable=False),
    sa.Column('short_description', sa.Text(), nullable=True),
    sa.Column('description', sa.Text(), server_default='', nullable=False),
    sa.Column('features', postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=False),
    sa.Column('category_id', sa.Integer(), nullable=False),
    sa.Column('brand', sa.String(length=100), nullable=True),
    sa.Column('price_cents', sa.Integer(), nullable=False),
    sa.Column('sale_price_cents', sa.Integer(), nullable=True),
    sa.Column('sale_starts_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('sale_ends_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('stock_qty', sa.Integer(), server_default='0', nullable=False),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('is_featured', sa.Boolean(), server_default=sa.text('false'), nullable=False),
    sa.Column('sold_count', sa.Integer(), server_default='0', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("jsonb_typeof(features) = 'array'", name=op.f('ck_products_features_is_array')),
    sa.CheckConstraint('price_cents > 0', name=op.f('ck_products_price_positive')),
    sa.CheckConstraint('sale_price_cents IS NULL OR (sale_price_cents > 0 AND sale_price_cents < price_cents)', name=op.f('ck_products_sale_price_valid')),
    sa.CheckConstraint('sale_starts_at IS NULL OR sale_ends_at IS NULL OR sale_ends_at > sale_starts_at', name=op.f('ck_products_sale_window_order')),
    sa.CheckConstraint('sold_count >= 0', name=op.f('ck_products_sold_count_non_negative')),
    sa.CheckConstraint('stock_qty >= 0', name=op.f('ck_products_stock_non_negative')),
    sa.ForeignKeyConstraint(['category_id'], ['categories.id'], name=op.f('fk_products_category_id_categories'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_products')),
    sa.UniqueConstraint('sku', name=op.f('uq_products_sku')),
    sa.UniqueConstraint('slug', name=op.f('uq_products_slug'))
    )
    op.create_index('ix_products_active_best_selling', 'products', [sa.literal_column('sold_count DESC'), sa.literal_column('id DESC')], unique=False, postgresql_where=sa.text('is_active'))
    op.create_index('ix_products_active_newest', 'products', [sa.literal_column('created_at DESC'), sa.literal_column('id DESC')], unique=False, postgresql_where=sa.text('is_active'))
    op.create_index(op.f('ix_products_category_id'), 'products', ['category_id'], unique=False)

    op.create_table('product_images',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('product_id', sa.Integer(), nullable=False),
    sa.Column('url', sa.String(length=500), nullable=False),
    sa.Column('cloudinary_public_id', sa.String(length=255), nullable=True),
    sa.Column('alt', sa.String(length=200), server_default='', nullable=False),
    sa.Column('sort_order', sa.Integer(), server_default='0', nullable=False),
    sa.ForeignKeyConstraint(['product_id'], ['products.id'], name=op.f('fk_product_images_product_id_products'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_product_images'))
    )
    op.create_index('ix_product_images_product_sort', 'product_images', ['product_id', 'sort_order', 'id'], unique=False)

    op.create_table('settings',
    sa.Column('key', sa.String(length=64), nullable=False),
    sa.Column('value', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('key', name=op.f('pk_settings'))
    )

    op.create_table('banners',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('layout', sa.String(length=10), nullable=False),
    sa.Column('eyebrow', sa.String(length=80), nullable=True),
    sa.Column('title', sa.String(length=200), nullable=False),
    sa.Column('subtitle', sa.String(length=300), nullable=True),
    sa.Column('image_url', sa.String(length=500), nullable=True),
    sa.Column('image_url_mobile', sa.String(length=500), nullable=True),
    sa.Column('image_focus', sa.String(length=40), nullable=True),
    sa.Column('tone', sa.String(length=10), nullable=True),
    sa.Column('link_url', sa.String(length=500), nullable=True),
    sa.Column('button_text', sa.String(length=60), nullable=True),
    sa.Column('sort_order', sa.Integer(), server_default='0', nullable=False),
    sa.Column('starts_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('ends_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("image_url IS NOT NULL OR layout = 'promo'", name=op.f('ck_banners_image_required')),
    sa.CheckConstraint("layout IN ('image', 'scene', 'promo')", name=op.f('ck_banners_layout_allowed')),
    sa.CheckConstraint("tone IS NULL OR tone IN ('red', 'ink', 'light')", name=op.f('ck_banners_tone_allowed')),
    sa.CheckConstraint('starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at', name=op.f('ck_banners_window_order')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_banners'))
    )
    op.create_index('ix_banners_active_sort', 'banners', ['sort_order', 'id'], unique=False, postgresql_where=sa.text('is_active'))

    op.execute(
        "CREATE INDEX ix_products_name_search ON products "
        "USING gin (public.f_unaccent(lower(name)) gin_trgm_ops)"
    )
    op.execute(
        "CREATE INDEX ix_categories_name_search ON categories "
        "USING gin (public.f_unaccent(lower(name)) gin_trgm_ops)"
    )


def downgrade() -> None:
    op.drop_table("banners")
    op.drop_table("settings")
    op.drop_table("product_images")
    op.drop_table("products")  # drops its indexes, including ix_products_name_search
    op.drop_table("categories")
    op.execute("DROP FUNCTION IF EXISTS public.f_unaccent(text)")
