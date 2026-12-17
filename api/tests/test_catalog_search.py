from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.factories import make_category, make_product

URL = "/api/v1/search/suggest"


@pytest.fixture
def catalogue(db: Session) -> None:
    kitchen = make_category(db, name="Kuzhina", slug="kuzhina")
    make_category(db, name="Çajra dhe kafe", slug="cajra", parent=kitchen)
    make_category(db, name="Fshehur çajnik", slug="fshehur", is_active=False)
    make_product(db, category=kitchen, slug="cajnik", name="Çajnik qelqi me filtër inoksi 1 L", images=1)
    make_product(db, category=kitchen, slug="pjate", name="Pjatë frutash për pemë")
    make_product(db, category=kitchen, slug="tenxhere", name="Tenxhere Qelqi 2 L")
    make_product(db, category=kitchen, slug="blender", name="Blender Nexser 1,5 L me mulli")
    make_product(db, category=kitchen, slug="cajnik-off", name="Çajnik i vjetër", is_active=False)


@pytest.mark.parametrize(
    ("q", "expected"),
    [("cajnik", "cajnik"), ("peme", "pjate"), ("tenxhere", "tenxhere"), ("TENXHERE qelqi", "tenxhere")],
)
def test_suggest_without_albanian_letters(client: TestClient, catalogue, q: str, expected: str) -> None:
    r = client.get(URL, params={"q": q})
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=60"
    assert [p["slug"] for p in r.json()["products"]] == [expected]


def test_suggest_returns_cards_and_categories(client: TestClient, catalogue) -> None:
    body = client.get(URL, params={"q": "caj"}).json()
    assert [p["slug"] for p in body["products"]] == ["cajnik"]
    assert body["products"][0]["image_url"] == "/test/cajnik-0.webp"
    assert body["categories"] == [{"slug": "cajra", "name": "Çajra dhe kafe"}]


def test_suggest_tolerates_a_typo(client: TestClient, catalogue) -> None:
    assert [p["slug"] for p in client.get(URL, params={"q": "blendr nexser"}).json()["products"]] == [
        "blender"
    ]


def test_suggest_ranks_prefix_first(db: Session, client: TestClient) -> None:
    cat = make_category(db)
    make_product(db, category=cat, slug="mid", name="Set me kanë elektrike")
    make_product(db, category=cat, slug="start", name="Kanë elektrike qelqi")
    assert [p["slug"] for p in client.get(URL, params={"q": "kane"}).json()["products"]] == [
        "start", "mid",
    ]  # fmt: skip


def test_suggest_caps_products_at_6(db: Session, client: TestClient) -> None:
    cat = make_category(db)
    for i in range(9):
        make_product(db, category=cat, name=f"Gotë uji {i}")
    assert len(client.get(URL, params={"q": "gote"}).json()["products"]) == 6


@pytest.mark.parametrize("q", ["", " ", "c", "  ç  "])
def test_suggest_min_length(client: TestClient, catalogue, q: str) -> None:
    r = client.get(URL, params={"q": q})
    assert r.status_code == 200
    assert r.json() == {"products": [], "categories": []}


def test_products_q_uses_the_same_search(client: TestClient, catalogue) -> None:
    r = client.get("/api/v1/products", params={"q": "peme"})
    assert [p["slug"] for p in r.json()["items"]] == ["pjate"]


# --- /products?sort=relevance ----------------------------------------------------------------------

PRODUCTS = "/api/v1/products"
T0 = datetime(2026, 12, 1, tzinfo=UTC)


def _slugs(response) -> list[str]:
    assert response.status_code == 200, response.text
    return [p["slug"] for p in response.json()["items"]]


@pytest.fixture
def ranked(db: Session) -> None:
    # Created best-match first, so newest and id desc both give the reverse of relevance.
    cat = make_category(db)
    make_product(db, category=cat, slug="prefix", name="Blender Nexser 1,5 L", created_at=T0)
    make_product(db, category=cat, slug="word", name="Mulli dhe blender dore", created_at=T0 + timedelta(hours=1))
    make_product(db, category=cat, slug="fuzzy", name="Blendr portativ", created_at=T0 + timedelta(hours=2))
    make_product(db, category=cat, slug="other", name="Tenxhere qelqi", created_at=T0 + timedelta(hours=3))


def test_relevance_prefix_then_word_then_fuzzy(client: TestClient, ranked) -> None:
    r = client.get(PRODUCTS, params={"q": "blender", "sort": "relevance"})
    assert _slugs(r) == ["prefix", "word", "fuzzy"]
    assert _slugs(client.get(PRODUCTS, params={"q": "blender"})) == ["fuzzy", "word", "prefix"]  # newest


def test_relevance_without_q_equals_newest(client: TestClient, ranked) -> None:
    newest = _slugs(client.get(PRODUCTS, params={"sort": "newest"}))
    assert newest == ["other", "fuzzy", "word", "prefix"]
    assert _slugs(client.get(PRODUCTS, params={"sort": "relevance"})) == newest
    assert _slugs(client.get(PRODUCTS, params={"sort": "relevance", "q": "  "})) == newest


def test_default_sort_with_q_is_still_newest(client: TestClient, ranked) -> None:
    assert _slugs(client.get(PRODUCTS, params={"q": "blender"})) == _slugs(
        client.get(PRODUCTS, params={"q": "blender", "sort": "newest"})
    )


def test_relevance_pagination_is_stable(db: Session, client: TestClient) -> None:
    cat = make_category(db)
    for i in range(7):  # equal rank, so only the id tie-break orders them
        make_product(db, category=cat, slug=f"gote-{i}", name="Gotë uji", created_at=T0)
    make_product(db, category=cat, slug="set-gote", name="Set gotë vere", created_at=T0)
    params = {"q": "gote", "sort": "relevance"}
    whole = _slugs(client.get(PRODUCTS, params={**params, "page_size": 48}))
    pages = [
        client.get(PRODUCTS, params={**params, "page_size": 3, "page": n}).json() for n in (1, 2, 3)
    ]
    paged = [p["slug"] for page in pages for p in page["items"]]
    assert paged == whole and len(set(paged)) == 8
    assert all(page["total"] == 8 for page in pages)
    assert whole[:7] == [f"gote-{i}" for i in reversed(range(7))] and whole[-1] == "set-gote"


def test_relevance_query_count(db: Session, client: TestClient, count_queries) -> None:
    cat = make_category(db)
    for i in range(30):
        make_product(db, category=cat, name=f"Gotë uji {i}", images=3)
    with count_queries() as counter:
        r = client.get(PRODUCTS, params={"q": "gote", "sort": "relevance", "page_size": 24})
    assert r.status_code == 200 and len(r.json()["items"]) == 24
    # categories + products page + count + images
    assert 3 <= counter.count <= 4, counter.count


def test_products_q_plan_uses_name_and_sku_indexes_with_hidden_category(db: Session) -> None:
    """`/products?q=` = BitmapOr of the name GIN index and ix_products_sku_lower (migration 0004),
    also when a category is hidden (visibility is `category_id NOT IN (hidden)`, never a long IN
    list that would steer the planner to the category index)."""
    from tests.security.test_wave1_review import _explain_products_query

    make_category(db, is_active=False)
    make_product(db, name="Çajnik qelqi me filtër", sku="VPD-1010")
    plan = _explain_products_query(db, "VPD-1010")
    assert "BitmapOr" in plan, plan
    assert "ix_products_name_search" in plan and "ix_products_sku_lower" in plan, plan
    assert "Seq Scan" not in plan, plan
