from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.factories import make_banner, make_category, make_product

NOW = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
H = timedelta(hours=1)


def test_category_tree(db: Session, client: TestClient) -> None:
    kitchen = make_category(db, name="Kuzhina", slug="kuzhina", icon="kitchen", blurb="Enë", sort_order=1)
    make_category(db, name="Shtëpia", slug="shtepia", icon="home", sort_order=0)
    make_category(db, name="Tenxhere", slug="tenxhere", parent=kitchen, sort_order=2)
    make_category(db, name="Gota", slug="gota", parent=kitchen, sort_order=1)
    hidden = make_category(db, name="Fshehur", slug="fshehur", parent=kitchen, is_active=False)
    make_category(db, name="Nën të fshehurën", slug="nen", parent=hidden)

    r = client.get("/api/v1/categories")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=60"
    tree = r.json()
    assert [c["slug"] for c in tree] == ["shtepia", "kuzhina"]
    k = tree[1]
    assert set(k) == {"id", "slug", "name", "image_url", "icon", "blurb", "children"}
    assert (k["icon"], k["blurb"], k["image_url"]) == ("kitchen", "Enë", None)
    assert [c["slug"] for c in k["children"]] == ["gota", "tenxhere"]
    assert k["children"][0]["children"] == []


def test_home_lists_limits_and_shape(db: Session, client: TestClient, pin_now, count_queries) -> None:
    pin_now(NOW)
    cat = make_category(db, slug="kuzhina")
    for i in range(15):
        make_product(
            db, category=cat, slug=f"p{i}", price_cents=2000,
            sale_price_cents=2000 - (i + 1) * 100, sold_count=i, created_at=NOW - i * H, images=2,
        )  # fmt: skip
    make_product(db, category=cat, slug="never-sold", created_at=NOW - 100 * H)
    with count_queries() as counter:
        r = client.get("/api/v1/home")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=60"
    body = r.json()
    assert set(body) == {"banners", "sale", "newest", "best_selling", "top_categories"}
    assert len(body["sale"]) == len(body["newest"]) == len(body["best_selling"]) == 12
    assert [p["slug"] for p in body["sale"][:2]] == ["p14", "p13"]  # biggest discount first
    assert [p["slug"] for p in body["newest"][:2]] == ["p0", "p1"]
    assert [p["slug"] for p in body["best_selling"][:2]] == ["p14", "p13"]
    assert "never-sold" not in {p["slug"] for p in body["best_selling"]}
    assert body["sale"][0]["image_url_2"] == "/test/p14-1.webp"
    assert [c["slug"] for c in body["top_categories"]] == ["kuzhina"]
    assert 4 <= counter.count <= 6, counter.count


def test_home_banners_window_and_order(db: Session, client: TestClient, pin_now) -> None:
    pin_now(NOW)
    make_banner(db, title="second", sort_order=2)
    make_banner(db, title="first", sort_order=1, starts_at=NOW, ends_at=NOW + H)
    make_banner(db, title="promo", layout="promo", tone="red", sort_order=3, ends_at=NOW + H)
    make_banner(db, title="not yet", starts_at=NOW + timedelta(seconds=1))
    make_banner(db, title="ended", ends_at=NOW)
    make_banner(db, title="inactive", is_active=False)
    banners = client.get("/api/v1/home").json()["banners"]
    assert [b["title"] for b in banners] == ["first", "second", "promo"]
    assert set(banners[0]) == {
        "id", "layout", "eyebrow", "title", "subtitle", "image_url", "image_url_mobile",
        "image_focus", "tone", "link_url", "button_text",
    }  # fmt: skip
    assert banners[2]["image_url"] is None and banners[2]["tone"] == "red"


def test_home_empty_store(client: TestClient) -> None:
    assert client.get("/api/v1/home").json() == {
        "banners": [], "sale": [], "newest": [], "best_selling": [], "top_categories": [],
    }  # fmt: skip
