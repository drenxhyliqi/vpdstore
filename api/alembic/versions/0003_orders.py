"""Orders: orders, order_items, order_status_history and the order_number_seq sequence.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-17

- order_number_seq is global (never reset per year); the service formats `VPD-<year>-<000123>`.
- order_items.product_id is ON DELETE SET NULL so order history survives a product delete; name,
  SKU and unit price are snapshotted on the row.
- order_status_history.changed_by_admin_id has no FK yet: migration 0004 (admin_users) adds it.
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(sa.schema.CreateSequence(sa.Sequence("order_number_seq")))

    op.create_table('orders',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('order_number', sa.String(length=32), nullable=False),
    sa.Column('status', sa.String(length=16), server_default='new', nullable=False),
    sa.Column('customer_name', sa.String(length=120), nullable=False),
    sa.Column('phone', sa.String(length=20), nullable=False),
    sa.Column('email', sa.String(length=254), nullable=True),
    sa.Column('city', sa.String(length=80), nullable=False),
    sa.Column('address', sa.String(length=300), nullable=False),
    sa.Column('note', sa.String(length=1000), nullable=True),
    sa.Column('subtotal_cents', sa.Integer(), nullable=False),
    sa.Column('delivery_fee_cents', sa.Integer(), nullable=False),
    sa.Column('total_cents', sa.Integer(), nullable=False),
    sa.Column('payment_method', sa.String(length=8), server_default='cod', nullable=False),
    sa.Column('ip_hash', sa.String(length=64), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("order_number ~ '^VPD-[0-9]{4}-[0-9]{6,}$'", name=op.f('ck_orders_order_number_format')),
    sa.CheckConstraint("payment_method IN ('cod')", name=op.f('ck_orders_payment_method_allowed')),
    sa.CheckConstraint("phone ~ '^\\+383[0-9]{8}$'", name=op.f('ck_orders_phone_normalised')),
    sa.CheckConstraint("status IN ('new', 'confirmed', 'shipped', 'delivered', 'cancelled')", name=op.f('ck_orders_status_allowed')),
    sa.CheckConstraint('delivery_fee_cents >= 0', name=op.f('ck_orders_delivery_fee_non_negative')),
    sa.CheckConstraint('subtotal_cents >= 0', name=op.f('ck_orders_subtotal_non_negative')),
    sa.CheckConstraint('total_cents = subtotal_cents + delivery_fee_cents', name=op.f('ck_orders_total_is_sum')),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_orders')),
    sa.UniqueConstraint('order_number', name=op.f('uq_orders_order_number'))
    )
    op.create_index(op.f('ix_orders_created_at'), 'orders', ['created_at'], unique=False)
    op.create_index(op.f('ix_orders_phone'), 'orders', ['phone'], unique=False)
    op.create_index('ix_orders_status_created', 'orders', ['status', sa.literal_column('created_at DESC')], unique=False)
    op.create_table('order_status_history',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('order_id', sa.Integer(), nullable=False),
    sa.Column('from_status', sa.String(length=16), nullable=True),
    sa.Column('to_status', sa.String(length=16), nullable=False),
    sa.Column('changed_by_admin_id', sa.Integer(), nullable=True),
    sa.Column('note', sa.String(length=1000), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("from_status IS NULL OR from_status IN ('new', 'confirmed', 'shipped', 'delivered', 'cancelled')", name=op.f('ck_order_status_history_from_status_allowed')),
    sa.CheckConstraint("to_status IN ('new', 'confirmed', 'shipped', 'delivered', 'cancelled')", name=op.f('ck_order_status_history_to_status_allowed')),
    sa.CheckConstraint('from_status IS DISTINCT FROM to_status', name=op.f('ck_order_status_history_status_changes')),
    sa.ForeignKeyConstraint(['order_id'], ['orders.id'], name=op.f('fk_order_status_history_order_id_orders'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_order_status_history'))
    )
    op.create_index('ix_order_status_history_order_created', 'order_status_history', ['order_id', 'created_at'], unique=False)
    op.create_table('order_items',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('order_id', sa.Integer(), nullable=False),
    sa.Column('product_id', sa.Integer(), nullable=True),
    sa.Column('product_name', sa.String(length=200), nullable=False),
    sa.Column('sku', sa.String(length=64), nullable=False),
    sa.Column('unit_price_cents', sa.Integer(), nullable=False),
    sa.Column('quantity', sa.Integer(), nullable=False),
    sa.Column('line_total_cents', sa.Integer(), nullable=False),
    sa.CheckConstraint('line_total_cents = unit_price_cents * quantity', name=op.f('ck_order_items_line_total_is_product')),
    sa.CheckConstraint('quantity BETWEEN 1 AND 10', name=op.f('ck_order_items_quantity_range')),
    sa.CheckConstraint('unit_price_cents > 0', name=op.f('ck_order_items_unit_price_positive')),
    sa.ForeignKeyConstraint(['order_id'], ['orders.id'], name=op.f('fk_order_items_order_id_orders'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['product_id'], ['products.id'], name=op.f('fk_order_items_product_id_products'), ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_order_items'))
    )
    op.create_index(op.f('ix_order_items_order_id'), 'order_items', ['order_id'], unique=False)
    op.create_index(op.f('ix_order_items_product_id'), 'order_items', ['product_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_order_items_product_id'), table_name='order_items')
    op.drop_index(op.f('ix_order_items_order_id'), table_name='order_items')
    op.drop_table('order_items')
    op.drop_index('ix_order_status_history_order_created', table_name='order_status_history')
    op.drop_table('order_status_history')
    op.drop_index('ix_orders_status_created', table_name='orders')
    op.drop_index(op.f('ix_orders_phone'), table_name='orders')
    op.drop_index(op.f('ix_orders_created_at'), table_name='orders')
    op.drop_table('orders')
    op.execute(sa.schema.DropSequence(sa.Sequence("order_number_seq")))
