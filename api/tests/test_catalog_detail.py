from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ProductImage

from tests.factories import make_category, make_product

NOW = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)

CARD_KEYS = {
    "id", "slug", "name", "price_cents", "sale_price_cents", "in_stock", "image_url", "image_url_2",
}  # fmt: skip
DETAIL_KEYS = CARD_KEYS | {
    "sku", "category", "breadcrumbs", "brand", "stock_qty", "short_description", "description",
    "features", "images", "sale_ends_at", "related",
}  # fmt: skip


def test_detail_matches_contract(db: Session, client: TestClient, pin_now) -> None:
    pin_now(NOW)
    root = make_category(db, name="Shtëpia", slug="shtepia")
    leaf = make_category(db, name="Kuzhina", slug="kuzhina", parent=root)
    product = make_product(
        db,
        category=leaf,
        name="Blender Nexser 1,5 L",
        slug="blender-nexser",
        sku="VPD-1001",
        brand="Nexser",
        price_cents=3990,
        sale_price_cents=2990,
        sale_ends_at=datetime(2026, 12, 31, 22, 59, 59, tzinfo=UTC),
        stock_qty=24,
        short_description="Blender 1,5 L.",
        description="**Markdown**",
        features=["Enë qelqi 1,5 L", "Thika inoksi"],
        images=["/x/2.webp", "/x/1.webp", "/x/3.webp"],
    )
    # Reorder: make the second-added image first.
    product_images = db.scalars(
        select(ProductImage).where(ProductImage.product_id == product.id).order_by(ProductImage.url)
    ).all()
    for order, img in enumerate(product_images):
        img.sort_order = order
    product_images[0].alt = ""
    db.flush()

    r = client.get("/api/v1/products/blender-nexser")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=60"
    body = r.json()
    assert set(body) == DETAIL_KEYS
    assert body["sale_price_cents"] == 2990
    assert body["sale_ends_at"] == "2026-12-31T22:59:59Z"
    assert body["category"] == {"slug": "kuzhina", "name": "Kuzhina"}
    assert body["breadcrumbs"] == [
        {"slug": "shtepia", "name": "Shtëpia"},
        {"slug": "kuzhina", "name": "Kuzhina"},
    ]
    assert body["images"] == [
        {"url": "/x/1.webp", "alt": None},  # empty alt is sent as null
        {"url": "/x/2.webp", "alt": "Blender Nexser 1,5 L 1"},
        {"url": "/x/3.webp", "alt": "Blender Nexser 1,5 L 3"},
    ]
    assert (body["image_url"], body["image_url_2"]) == ("/x/1.webp", "/x/2.webp")
    assert body["features"] == ["Enë qelqi 1,5 L", "Thika inoksi"]
    assert (body["sku"], body["brand"], body["stock_qty"]) == ("VPD-1001", "Nexser", 24)
    assert body["related"] == []


def test_detail_defaults_for_empty_fields(db: Session, client: TestClient) -> None:
    make_product(db, slug="plain")
    body = client.get("/api/v1/products/plain").json()
    assert body["features"] == []
    assert body["short_description"] is None
    assert body["description"] == ""
    assert body["images"] == []
    assert body["sale_ends_at"] is None


def test_related_same_category_excludes_self_and_caps_at_8(db: Session, client: TestClient) -> None:
    cat = make_category(db)
    other = make_category(db)
    make_product(db, category=cat, slug="me")
    for i in range(10):
        make_product(db, category=cat, slug=f"sib-{i}", sold_count=i, images=1)
    make_product(db, category=cat, slug="sib-inactive", is_active=False, sold_count=100)
    make_product(db, category=other, slug="elsewhere", sold_count=100)
    related = client.get("/api/v1/products/me").json()["related"]
    assert [p["slug"] for p in related] == [f"sib-{i}" for i in range(9, 1, -1)]
    assert set(related[0]) == CARD_KEYS
    assert related[0]["image_url"] == "/test/sib-9-0.webp"


def test_detail_404s(db: Session, client: TestClient) -> None:
    make_product(db, slug="inactive", is_active=False)
    make_product(db, slug="hidden-cat", category=make_category(db, is_active=False))
    for slug in ("nuk-ekziston", "inactive", "hidden-cat"):
        r = client.get(f"/api/v1/products/{slug}")
        assert r.status_code == 404
        assert r.json() == {"detail": "Produkti nuk u gjet.", "code": "not_found"}


def test_detail_sale_not_started_hides_sale(db: Session, client: TestClient, pin_now) -> None:
    pin_now(NOW)
    make_product(
        db, slug="soon", price_cents=2000, sale_price_cents=1000,
        sale_starts_at=NOW + timedelta(days=1), sale_ends_at=NOW + timedelta(days=5),
    )  # fmt: skip
    body = client.get("/api/v1/products/soon").json()
    assert body["sale_price_cents"] is None and body["sale_ends_at"] is None


def test_detail_query_count(db: Session, client: TestClient, count_queries) -> None:
    cat = make_category(db)
    make_product(db, category=cat, slug="main", images=3)
    for _ in range(8):
        make_product(db, category=cat, images=2)
    with count_queries() as counter:
        assert client.get("/api/v1/products/main").status_code == 200
    # product, its images, categories, related, related images
    assert 3 <= counter.count <= 5, counter.count
