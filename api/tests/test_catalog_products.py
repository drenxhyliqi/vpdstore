from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.factories import make_category, make_product

URL = "/api/v1/products"
NOW = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
H = timedelta(hours=1)
DAY = timedelta(days=1)


def slugs(response) -> list[str]:
    assert response.status_code == 200, response.text
    return [item["slug"] for item in response.json()["items"]]


@pytest.fixture
def at_now(pin_now) -> None:
    pin_now(NOW)


# --- shape, visibility -----------------------------------------------------------------------------


def test_list_shape_and_cache_header(db: Session, client: TestClient) -> None:
    make_product(db, slug="a", name="A", price_cents=3990, images=3)
    r = client.get(URL)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=60"
    body = r.json()
    assert body == {
        "items": [
            {
                "id": body["items"][0]["id"],
                "slug": "a",
                "name": "A",
                "price_cents": 3990,
                "sale_price_cents": None,
                "in_stock": True,
                "image_url": "/test/a-0.webp",
                "image_url_2": "/test/a-1.webp",
            }
        ],
        "total": 1,
        "page": 1,
        "page_size": 24,
    }


def test_card_without_images_has_null_urls(db: Session, client: TestClient) -> None:
    make_product(db, slug="bare")
    item = client.get(URL).json()["items"][0]
    assert item["image_url"] is None and item["image_url_2"] is None


def test_inactive_products_and_categories_are_hidden(db: Session, client: TestClient) -> None:
    active_cat = make_category(db)
    hidden_cat = make_category(db, is_active=False)
    child_of_hidden = make_category(db, parent=hidden_cat)
    make_product(db, category=active_cat, slug="shown")
    make_product(db, category=active_cat, slug="inactive", is_active=False)
    make_product(db, category=hidden_cat, slug="in-hidden-cat")
    make_product(db, category=child_of_hidden, slug="under-hidden-parent")
    assert slugs(client.get(URL)) == ["shown"]
    assert client.get(URL, params={"category": hidden_cat.slug}).status_code == 404


def test_unknown_category_is_404(client: TestClient) -> None:
    r = client.get(URL, params={"category": "nuk-ekziston"})
    assert r.status_code == 404
    assert r.json() == {"detail": "Kategoria nuk u gjet.", "code": "not_found"}
    assert "cache-control" not in r.headers


def test_category_filter_includes_subcategories(db: Session, client: TestClient) -> None:
    root = make_category(db, slug="kuzhina")
    child = make_category(db, parent=root)
    grandchild = make_category(db, parent=child)
    other = make_category(db)
    make_product(db, category=root, slug="p-root", created_at=NOW - 3 * H)
    make_product(db, category=child, slug="p-child", created_at=NOW - 2 * H)
    make_product(db, category=grandchild, slug="p-grandchild", created_at=NOW - H)
    make_product(db, category=other, slug="p-other")
    assert slugs(client.get(URL, params={"category": "kuzhina"})) == [
        "p-grandchild", "p-child", "p-root",
    ]  # fmt: skip
    assert slugs(client.get(URL, params={"category": child.slug})) == ["p-grandchild", "p-child"]


# --- filters ---------------------------------------------------------------------------------------


def test_in_stock_filter(db: Session, client: TestClient) -> None:
    make_product(db, slug="has", stock_qty=2)
    make_product(db, slug="none", stock_qty=0)
    assert slugs(client.get(URL, params={"in_stock": "true"})) == ["has"]
    assert sorted(slugs(client.get(URL, params={"in_stock": "false"}))) == ["has", "none"]
    none = next(i for i in client.get(URL).json()["items"] if i["slug"] == "none")
    assert none["in_stock"] is False


def test_brand_filter_is_case_insensitive(db: Session, client: TestClient) -> None:
    make_product(db, slug="nexser", brand="Nexser")
    make_product(db, slug="other", brand="Tefal")
    make_product(db, slug="nobrand")
    assert slugs(client.get(URL, params={"brand": "nexser"})) == ["nexser"]


def test_price_filters_use_the_price_paid_now(db: Session, client: TestClient, at_now) -> None:
    make_product(db, slug="cheap", price_cents=1000)
    make_product(db, slug="on-sale", price_cents=5000, sale_price_cents=1500)
    make_product(db, slug="sale-over", price_cents=5000, sale_price_cents=1500, sale_ends_at=NOW - H)
    make_product(db, slug="dear", price_cents=4000)
    result = slugs(client.get(URL, params={"min_price": 1200, "max_price": 2000}))
    assert result == ["on-sale"]
    assert sorted(slugs(client.get(URL, params={"max_price": 1500}))) == ["cheap", "on-sale"]


def test_on_sale_filter(db: Session, client: TestClient, at_now) -> None:
    make_product(db, slug="sale", price_cents=2000, sale_price_cents=1000)
    make_product(db, slug="future", price_cents=2000, sale_price_cents=1000, sale_starts_at=NOW + H)
    make_product(db, slug="regular", price_cents=2000)
    assert slugs(client.get(URL, params={"on_sale": "true"})) == ["sale"]


def test_q_filter_and_sku(db: Session, client: TestClient) -> None:
    make_product(db, slug="cajnik", name="Çajnik qelqi me filtër", sku="VPD-1010")
    make_product(db, slug="blender", name="Blender Nexser", sku="VPD-1001")
    assert slugs(client.get(URL, params={"q": "cajnik filter"})) == ["cajnik"]
    assert slugs(client.get(URL, params={"q": "vpd-1001"})) == ["blender"]
    assert slugs(client.get(URL, params={"q": "  VPD-1001 "})) == ["blender"]  # trimmed, any case


def test_q_like_wildcards_are_escaped(db: Session, client: TestClient) -> None:
    """`q=100%` must find only the literal "100%". Unescaped, the pattern `%100%%` would also match
    "AB1009". The decoy hides "100" inside a word on purpose: a name with "100" or "1000" as a word
    matches anyway through the trigram (typo) branch, whatever the escaping."""
    make_product(db, slug="literal", name="Peshqir 100% pamuk")
    make_product(db, slug="decoy", name="Kosh plastik AB1009")
    assert slugs(client.get(URL, params={"q": "100%"})) == ["literal"]
    # Control: without the `%`, both contain "100".
    assert sorted(slugs(client.get(URL, params={"q": "100"}))) == ["decoy", "literal"]


# --- sale window -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("moment", "expected"),
    [
        (NOW - timedelta(seconds=1), None),  # before start
        (NOW, 1500),  # exactly at start: active
        (NOW + DAY, 1500),  # inside
        (NOW + 2 * DAY - timedelta(seconds=1), 1500),  # last second
        (NOW + 2 * DAY, None),  # exactly at end: over
    ],
)
def test_sale_window_edges(db: Session, client: TestClient, pin_now, moment, expected) -> None:
    make_product(
        db, slug="w", price_cents=3000, sale_price_cents=1500,
        sale_starts_at=NOW, sale_ends_at=NOW + 2 * DAY,
    )  # fmt: skip
    pin_now(moment)
    assert client.get(URL).json()["items"][0]["sale_price_cents"] == expected
    detail = client.get(f"{URL}/w").json()
    assert detail["sale_price_cents"] == expected
    assert detail["sale_ends_at"] == ("2026-12-19T12:00:00Z" if expected else None)
    on_sale = slugs(client.get(URL, params={"on_sale": "true"}))
    assert on_sale == (["w"] if expected else [])


def test_open_ended_sale_bounds(db: Session, client: TestClient, at_now) -> None:
    make_product(db, slug="no-bounds", price_cents=3000, sale_price_cents=2000)
    make_product(db, slug="no-start", price_cents=3000, sale_price_cents=2000, sale_ends_at=NOW + H)
    make_product(db, slug="no-end", price_cents=3000, sale_price_cents=2000, sale_starts_at=NOW - H)
    items = client.get(URL).json()["items"]
    assert {i["slug"]: i["sale_price_cents"] for i in items} == {
        "no-bounds": 2000, "no-start": 2000, "no-end": 2000,
    }  # fmt: skip


# --- sorting ---------------------------------------------------------------------------------------


@pytest.fixture
def sortable(db: Session, at_now) -> None:
    #            slug     price  sale  sold  created
    make_product(db, slug="a", price_cents=1000, sold_count=5, created_at=NOW - 4 * H)
    make_product(db, slug="b", price_cents=4000, sale_price_cents=2000, sold_count=50, created_at=NOW - 3 * H)  # 50 %
    make_product(db, slug="c", price_cents=3000, sale_price_cents=2700, sold_count=5, created_at=NOW - 2 * H)  # 10 %
    make_product(db, slug="d", price_cents=2500, sold_count=20, created_at=NOW - H)
    # expired sale: sorts at its regular price and with no discount
    make_product(db, slug="e", price_cents=9000, sale_price_cents=100, sale_ends_at=NOW - H, created_at=NOW - 5 * H)


@pytest.mark.parametrize(
    ("sort", "expected"),
    [
        ("newest", ["d", "c", "b", "a", "e"]),
        ("price_asc", ["a", "b", "d", "c", "e"]),  # effective: a 1000, b 2000, d 2500, c 2700, e 9000
        ("price_desc", ["e", "c", "d", "b", "a"]),
        ("best_selling", ["b", "d", "c", "a", "e"]),  # ties (a, c at 5) by id desc
        ("discount", ["b", "c", "e", "d", "a"]),  # no discount: id desc
        ("relevance", ["d", "c", "b", "a", "e"]),  # no q: same as newest
    ],
)
def test_sorts(client: TestClient, sortable, sort: str, expected: list[str]) -> None:
    assert slugs(client.get(URL, params={"sort": sort})) == expected


def test_default_sort_is_newest(client: TestClient, sortable) -> None:
    assert slugs(client.get(URL)) == ["d", "c", "b", "a", "e"]


def test_invalid_sort_is_422(client: TestClient) -> None:
    assert client.get(URL, params={"sort": "cheapest"}).status_code == 422


# --- pagination ------------------------------------------------------------------------------------


def test_pagination(db: Session, client: TestClient) -> None:
    for i in range(5):
        make_product(db, slug=f"p{i}", created_at=NOW - i * H)
    page1 = client.get(URL, params={"page_size": 2}).json()
    page3 = client.get(URL, params={"page_size": 2, "page": 3}).json()
    beyond = client.get(URL, params={"page_size": 2, "page": 4}).json()
    assert [i["slug"] for i in page1["items"]] == ["p0", "p1"]
    assert (page1["total"], page1["page"], page1["page_size"]) == (5, 1, 2)
    assert [i["slug"] for i in page3["items"]] == ["p4"]
    assert page3["total"] == 5
    assert beyond["items"] == [] and beyond["total"] == 5


@pytest.mark.parametrize(
    "params",
    [{"page": 0}, {"page": -1}, {"page_size": 0}, {"page_size": 49}, {"min_price": -1}, {"page": "x"}],
)
def test_pagination_bounds_are_422(client: TestClient, params: dict) -> None:
    assert client.get(URL, params=params).status_code == 422


def test_page_size_48_is_allowed(client: TestClient) -> None:
    assert client.get(URL, params={"page_size": 48}).status_code == 200


# --- N+1 guard -------------------------------------------------------------------------------------


def test_list_query_count_is_constant(db: Session, client: TestClient, count_queries) -> None:
    category = make_category(db)
    for i in range(30):
        make_product(db, category=category, images=3, sold_count=i)
    with count_queries() as counter:
        r = client.get(URL, params={"page_size": 24, "category": category.slug})
    assert r.status_code == 200 and len(r.json()["items"]) == 24
    assert all(item["image_url_2"] for item in r.json()["items"])
    # categories + products page + count + images
    assert 3 <= counter.count <= 4, counter.count


# --- slugs -----------------------------------------------------------------------------------------


def test_slugs_lists_visible_products_only(db: Session, client: TestClient) -> None:
    make_product(db, slug="visible")
    make_product(db, slug="inactive", is_active=False)
    make_product(db, slug="hidden-cat", category=make_category(db, is_active=False))
    r = client.get(f"{URL}/slugs")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=60"
    body = r.json()
    assert [row["slug"] for row in body] == ["visible"]
    assert set(body[0]) == {"slug", "updated_at"}
    assert body[0]["updated_at"].endswith("Z")
