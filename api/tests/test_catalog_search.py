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
