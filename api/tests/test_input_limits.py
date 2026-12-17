"""Input limits (docs/api-contract.md v1.7, "Input limits"): bad input is a 422 or 404, never a 500,
and a malformed `{slug}` is answered without touching the database."""

import pytest
from fastapi.testclient import TestClient
from pydantic import TypeAdapter, ValidationError
from sqlalchemy.orm import Session

from app.core.inputs import CATEGORY_SLUG_MAX_LENGTH, SLUG_MAX_LENGTH, is_valid_slug
from app.schemas.catalog import CategorySlugStr, SlugStr
from app.main import app
from tests.factories import make_product

API = "/api/v1"


@pytest.fixture
def raw_client(client: TestClient) -> TestClient:
    """The real app on the test session, returning 500s instead of raising them."""
    return TestClient(app, raise_server_exceptions=False)


CONTROL_CHARS = ["\x00", "\x01", "\t", "\n", "\r", "\x1f", "\x7f", "\x85", "\x9f"]


@pytest.mark.parametrize("char", CONTROL_CHARS)
@pytest.mark.parametrize(
    ("path", "param"),
    [
        (f"{API}/products", "q"),
        (f"{API}/products", "brand"),
        (f"{API}/products", "category"),
        (f"{API}/search/suggest", "q"),
    ],
)
def test_control_characters_in_text_params_are_422(
    raw_client: TestClient, path: str, param: str, char: str
) -> None:
    r = raw_client.get(path, params={param: f"ab{char}cd"})
    assert r.status_code == 422, (param, repr(char), r.text)


@pytest.mark.parametrize(
    ("path", "param", "limit"),
    [
        (f"{API}/products", "q", 200),
        (f"{API}/products", "brand", 100),
        (f"{API}/products", "category", 140),
        (f"{API}/search/suggest", "q", 200),
    ],
)
def test_text_length_caps(client: TestClient, path: str, param: str, limit: int) -> None:
    assert client.get(path, params={param: "a" * (limit + 1)}).status_code == 422
    # At the cap it is accepted (an unknown category is then a 404, not a 422).
    assert client.get(path, params={param: "a" * limit}).status_code in (200, 404)


def test_albanian_letters_and_punctuation_are_fine(db: Session, client: TestClient) -> None:
    make_product(db, slug="cajnik", name="Çajnik qelqi me filtër", brand="Nexsër")
    r = client.get(f"{API}/products", params={"q": "çajnik, filtër!", "brand": "Nexsër"})
    assert r.status_code == 200 and r.json()["total"] == 1
    assert client.get(f"{API}/search/suggest", params={"q": "pemë & lule"}).status_code == 200


@pytest.mark.parametrize("param", ["min_price", "max_price"])
@pytest.mark.parametrize("value", [-1, 100_000_001, 2_147_483_648, 10**20])
def test_price_bounds_are_422(raw_client: TestClient, param: str, value: int) -> None:
    assert raw_client.get(f"{API}/products", params={param: value}).status_code == 422


@pytest.mark.parametrize("value", [0, 100_000_000])
def test_price_bounds_inclusive(client: TestClient, value: int) -> None:
    r = client.get(f"{API}/products", params={"min_price": value, "max_price": value})
    assert r.status_code == 200


@pytest.mark.parametrize(("page", "status"), [(0, 422), (1, 200), (10_000, 200), (10_001, 422)])
def test_page_bounds(client: TestClient, page: int, status: int) -> None:
    assert client.get(f"{API}/products", params={"page": page}).status_code == status


BAD_SLUGS = [
    "a%00b",  # NUL byte
    "Blender",  # uppercase
    "set_1",  # underscore
    "got%C3%AB-uji",  # "gotë-uji"
    "-a",
    "a-",
    "a--b",
    "a%20b",
    "a" * 221,  # too long
]


@pytest.mark.parametrize("slug", BAD_SLUGS)
def test_malformed_slug_is_404_without_a_query(
    raw_client: TestClient, count_queries, slug: str
) -> None:
    with count_queries() as counter:
        r = raw_client.get(f"{API}/products/{slug}")
    assert r.status_code == 404, r.text
    assert r.json() == {"detail": "Produkti nuk u gjet.", "code": "not_found"}
    assert counter.count == 0


def test_longest_valid_slug_is_looked_up(db: Session, client: TestClient) -> None:
    slug = "a" * 220
    make_product(db, slug=slug)
    assert client.get(f"{API}/products/{slug}").status_code == 200


@pytest.mark.parametrize(
    ("value", "valid"),
    [("blender-nexser", True), ("a", True), ("1-2-3", True), ("a" * 220, True),
     ("a" * 221, False), ("", False), ("A", False), ("a_b", False), ("a--b", False),
     ("-a", False), ("a-", False), ("ë", False), ("a\n", False), ("a\x00", False)],
)  # fmt: skip
def test_is_valid_slug(value: str, valid: bool) -> None:
    assert is_valid_slug(value) is valid


def test_slug_limits_match_the_columns() -> None:
    assert (SLUG_MAX_LENGTH, CATEGORY_SLUG_MAX_LENGTH) == (220, 140)


@pytest.mark.parametrize(
    ("slug_type", "limit"), [(SlugStr, 220), (CategorySlugStr, 140)], ids=["product", "category"]
)
def test_slug_input_types_cap_length(slug_type: object, limit: int) -> None:
    adapter = TypeAdapter(slug_type)
    assert adapter.validate_python("a" * limit) == "a" * limit
    with pytest.raises(ValidationError):
        adapter.validate_python("a" * (limit + 1))


def test_category_slug_of_141_chars_is_rejected(raw_client: TestClient) -> None:
    assert not is_valid_slug("a" * 141, CATEGORY_SLUG_MAX_LENGTH)
    assert is_valid_slug("a" * 140, CATEGORY_SLUG_MAX_LENGTH)
    r = raw_client.get(f"{API}/products", params={"category": "a" * 141})
    assert r.status_code == 422


def test_product_slug_of_221_chars_is_404(raw_client: TestClient) -> None:
    r = raw_client.get(f"{API}/products/{'a' * 221}")
    assert r.status_code == 404
    assert r.json() == {"detail": "Produkti nuk u gjet.", "code": "not_found"}


@pytest.mark.parametrize("path", [f"{API}/products", f"{API}/search/suggest"])
@pytest.mark.parametrize("q", ["çajnik\tqelqi", "çajnik\nqelqi", "çajnik\r\nqelqi"])
def test_search_rejects_tab_and_newline(raw_client: TestClient, path: str, q: str) -> None:
    assert raw_client.get(path, params={"q": q}).status_code == 422


def test_search_accepts_inner_spaces(db: Session, client: TestClient) -> None:
    make_product(db, slug="cajnik-qelqi", name="Çajnik qelqi me filtër")
    r = client.get(f"{API}/products", params={"q": "çajnik qelqi"})
    assert r.status_code == 200 and r.json()["total"] == 1
    r = client.get(f"{API}/search/suggest", params={"q": "cajnik qelqi"})
    assert r.status_code == 200
    assert [p["slug"] for p in r.json()["products"]] == ["cajnik-qelqi"]
