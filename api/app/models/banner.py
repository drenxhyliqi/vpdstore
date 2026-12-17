from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Index, String, func, text, true
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

BANNER_LAYOUTS = ("image", "scene", "promo")
BANNER_TONES = ("red", "ink", "light")


def _in(values: tuple[str, ...]) -> str:
    return "(" + ", ".join(f"'{v}'" for v in values) + ")"


class Banner(Base):
    """Homepage hero slide (contract v1.2). `image` = photo only (title is its alt text),
    `scene` = photo with text overlay, `promo` = coloured panel without a photo."""

    __tablename__ = "banners"
    __table_args__ = (
        CheckConstraint(f"layout IN {_in(BANNER_LAYOUTS)}", name="layout_allowed"),
        CheckConstraint(f"tone IS NULL OR tone IN {_in(BANNER_TONES)}", name="tone_allowed"),
        CheckConstraint("image_url IS NOT NULL OR layout = 'promo'", name="image_required"),
        CheckConstraint(
            "starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at", name="window_order"
        ),
        Index("ix_banners_active_sort", "sort_order", "id", postgresql_where=text("is_active")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    layout: Mapped[str] = mapped_column(String(10))
    eyebrow: Mapped[str | None] = mapped_column(String(80))
    title: Mapped[str] = mapped_column(String(200))
    subtitle: Mapped[str | None] = mapped_column(String(300))
    image_url: Mapped[str | None] = mapped_column(String(500))
    image_url_mobile: Mapped[str | None] = mapped_column(String(500))
    image_focus: Mapped[str | None] = mapped_column(String(40))
    tone: Mapped[str | None] = mapped_column(String(10))
    link_url: Mapped[str | None] = mapped_column(String(500))
    button_text: Mapped[str | None] = mapped_column(String(60))
    sort_order: Mapped[int] = mapped_column(default=0, server_default="0")
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_active: Mapped[bool] = mapped_column(default=True, server_default=true())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
