"""The 422 handler (app.core.errors, contract v1.10): `{"detail": [{type, loc, msg}]}`, never the
client's `input`/`ctx`, always JSON-encodable, and never a 500 for values `json` accepts but JSON
cannot encode (NaN, Infinity, 1e400, lone surrogates, deep nesting) or bodies `json` cannot decode."""

import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, ConfigDict, Field

from app.core.errors import MAX_VALIDATION_ERRORS, register_error_handlers, validation_error_items
from app.main import app

JSON = {"Content-Type": "application/json"}


class Line(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product_id: int = Field(ge=1)
    quantity: int = Field(ge=1, le=10)


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str = Field(min_length=2, max_length=100)
    items: list[Line] = Field(default_factory=list, max_length=50)


@pytest.fixture
def bare() -> TestClient:
    """Handlers only, no database."""
    test_app = FastAPI()
    register_error_handlers(test_app)

    @test_app.post("/echo")
    def echo(body: Body) -> dict:
        return body.model_dump()

    return TestClient(test_app, raise_server_exceptions=False)


@pytest.fixture
def raw(client: TestClient) -> TestClient:
    """The real app on the test session, returning 500s instead of raising them."""
    return TestClient(app, raise_server_exceptions=False)


def _assert_clean_422(r) -> list[dict]:
    assert r.status_code == 422, (r.status_code, r.text[:300])
    body = r.json()
    assert set(body) == {"detail"}
    for item in body["detail"]:
        assert set(item) == {"type", "loc", "msg"}
        assert isinstance(item["type"], str) and isinstance(item["msg"], str)
        assert all(isinstance(part, (str, int)) for part in item["loc"])
    return body["detail"]


BAD_BODIES = [
    '{"full_name":"Besa","items":[{"product_id":1e400,"quantity":1}]}',
    '{"full_name":"Besa","items":[{"product_id":NaN,"quantity":1}]}',
    '{"full_name":"Besa","items":[{"product_id":1,"quantity":-Infinity}]}',
    '{"full_name":"Besa","items":[],"x":Infinity}',
    '{"full_name":"Besa \\ud800 Gashi","items":[]}',  # lone surrogate in a value
    '{"full_name":"Besa","\\udfff":1}',  # lone surrogate in an unknown key (ends up in `loc`)
    '{"full_name":"Besa","items":' + "[" * 5000 + "]" * 5000 + "}",  # parses; input recurses
    '{"full_name":"Besa","items":' + "[" * 25000 + "]" * 25000 + "}",  # json.loads RecursionError
    '{"full_name":"Besa","items":[',  # JSONDecodeError
]


@pytest.mark.parametrize("raw_body", BAD_BODIES)
def test_bad_bodies_are_clean_422(bare: TestClient, raw_body: str) -> None:
    _assert_clean_422(bare.post("/echo", content=raw_body, headers=JSON))


def test_invalid_utf8_is_422(bare: TestClient) -> None:
    detail = _assert_clean_422(bare.post("/echo", content=b'{"full_name":"\xff\xfe"}', headers=JSON))
    assert detail[0]["type"] == "json_invalid"


def test_too_deep_for_json_is_json_invalid(bare: TestClient) -> None:
    deep = '{"items":' + "[" * 25000 + "]" * 25000 + "}"
    detail = _assert_clean_422(bare.post("/echo", content=deep, headers=JSON))
    assert detail == [{"type": "json_invalid", "loc": ["body"], "msg": "JSON decode error"}]


def test_input_is_never_echoed(bare: TestClient) -> None:
    r = bare.post("/echo", content=json.dumps({"full_name": "x", "phone": "044999888"}), headers=JSON)
    detail = _assert_clean_422(r)
    assert "044999888" not in r.text and '"x"' not in r.text
    # loc[1] is the field name, as checkout maps it.
    assert {tuple(d["loc"][:2]) for d in detail} == {("body", "full_name"), ("body", "phone")}


def test_error_list_is_capped(bare: TestClient) -> None:
    many = {"full_name": "Besa", **{f"k{i}": 1 for i in range(500)}}
    detail = _assert_clean_422(bare.post("/echo", content=json.dumps(many), headers=JSON))
    assert len(detail) == MAX_VALIDATION_ERRORS


def test_items_are_sanitised() -> None:
    items = validation_error_items(
        [{"type": "x", "loc": ("body", "\ud800", 3, True), "msg": "bad \udc80", "input": float("nan"),
          "ctx": {"error": ValueError("e")}, "url": "https://errors.pydantic.dev"}]
    )  # fmt: skip
    assert items == [{"type": "x", "loc": ["body", "?", 3, "True"], "msg": "bad ?"}]
    json.dumps(items, allow_nan=False).encode("utf-8")


@pytest.mark.parametrize(
    "raw_body",
    [
        '{"items":[{"product_id":1e400,"quantity":1}]}',
        '{"items":[{"product_id":NaN,"quantity":1}]}',
        '{"items":[],"x":-Infinity}',
        '{"items":' + "[" * 25000 + "]" * 25000 + "}",
    ],
)
def test_real_quote_endpoint_never_500s(raw: TestClient, raw_body: str) -> None:
    _assert_clean_422(raw.post("/api/v1/cart/quote", content=raw_body, headers=JSON))
