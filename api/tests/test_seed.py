from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

import app.seed as seed_module
from app.core.config import Settings
from app.models import Banner, Category, Product, ProductImage, Setting

NOW = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)


def _counts(db: Session) -> dict[str, int]:
    return {
        m.__tablename__: db.scalar(select(func.count()).select_from(m)) or 0
        for m in (Category, Product, ProductImage, Banner, Setting)
    }


def test_seed_is_idempotent_and_serves_the_demo_catalogue(
    db: Session, client: TestClient, pin_now
) -> None:
    seed_module.seed(db, NOW)
    first = _counts(db)
    seed_module.seed(db, NOW)
    assert _counts(db) == first == {
        "categories": 6, "products": 12, "product_images": 48, "banners": 4, "settings": 9,
    }  # fmt: skip

    pin_now(NOW)
    home = client.get("/api/v1/home").json()
    assert [c["slug"] for c in home["top_categories"]][:2] == ["kuzhina", "shtepia"]
    assert [p["slug"] for p in home["best_selling"]] == [
        "masazhues-kembesh", "blender-nexser", "furre-elektrike-nexser",
        "dispenzer-uji", "kane-elektrike-qelqi", "set-thikash-me-mbajtese",
    ]  # fmt: skip
    assert home["newest"][0]["slug"] == "fshese-dore-per-makine"
    assert len(home["sale"]) == 8
    assert home["banners"][0]["image_url"] == "/hero/scene-kuzhina-1493.webp"
    assert home["banners"][0]["image_url_mobile"] == "/hero/scene-kuzhina-960.webp"

    detail = client.get("/api/v1/products/blender-nexser").json()
    assert detail["sale_price_cents"] == 3990
    assert detail["sale_ends_at"] == "2027-01-16T22:59:59Z"
    assert detail["image_url"] == "/demo-products/blender-nexser.webp"
    assert len(detail["images"]) == 4

    suggest = client.get("/api/v1/search/suggest", params={"q": "cajnik"}).json()
    assert [p["slug"] for p in suggest["products"]] == ["cajnik-qelqi-me-filter"]


def test_seed_refuses_production(monkeypatch: pytest.MonkeyPatch, capsys) -> None:
    prod = Settings(
        _env_file=None,  # type: ignore[call-arg]
        env="production",
        jwt_secret="x" * 40,
        web_origin="https://www.vpd.test",
        database_url="postgresql+psycopg://shop:secret@db.vpd.test/vpd",
    )
    monkeypatch.setattr(seed_module, "get_settings", lambda: prod)
    assert seed_module.main() == 1
    assert "Refusing" in capsys.readouterr().err
