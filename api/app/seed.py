"""Development seed: `python -m app.seed`.

Loads the demo catalogue the storefront was built with (web/lib/site.ts, products.ts, hero.ts,
checkout.ts): home accessories and small appliances only. Idempotent: categories and products are
upserted by slug, settings by key, banners by title; product images are replaced. Sale windows are
refreshed on every run so the demo sales stay active. Refuses to run when ENV=production.

Images are site-relative paths to the pre-sized files in web/public (contract v1.1, dev only).
"""

import sys
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Banner, Category, Product, ProductImage, Setting
from app.services.catalog import DEFAULT_DELIVERY_CITIES

CATEGORIES = [  # web/lib/site.ts navCategories, in menu order
    ("kuzhina", "Kuzhina", "kitchen", "Enë, vegla dhe pajisje gatimi"),
    ("shtepia", "Shtëpia", "home", "Rehati për çdo dhomë"),
    ("kopshti", "Kopshti", "garden", "Vegla dhe ndriçim"),
    ("dekorime", "Dekorime", "decor", "Pasqyra, vazo dhe detaje"),
    ("kujdes-personal", "Kujdes personal", "care", "Masazh, bukuri dhe higjienë"),
    ("elektroshtepiake", "Elektroshtëpiake", "appliances", "Pajisje të vogla për shtëpinë"),
]

# web/lib/products.ts, in catalogue order (the last one is the newest).
PRODUCTS: list[dict[str, Any]] = [
    {
        "slug": "blender-nexser", "name": "Blender Nexser 1,5 L me mulli", "sku": "VPD-1001",
        "category": "kuzhina", "brand": "Nexser", "price": 5990, "sale": 3990, "stock": 24,
        "short": "Blender 1,5 L me mulli shtesë për kafe dhe erëza. Ideal për smoothie, supa dhe salca.",
        "description": "Blenderi Nexser bluan dhe përzien shpejt falë thikave prej inoksi dhe motorit të fuqishëm. Ena prej qelqi është e lehtë për t’u pastruar, ndërsa mulli i vogël shërben për kafe, arra dhe erëza.",
        "features": ["Enë qelqi 1,5 L", "Mulli shtesë për kafe dhe erëza", "Thika prej inoksi", "Disa shpejtësi + funksion pulse"],
    },
    {
        "slug": "set-thikash-me-mbajtese", "name": "Set thikash dhe veglash kuzhine me mbajtëse",
        "sku": "VPD-1002", "category": "kuzhina", "price": 3490, "sale": 2490, "stock": 8,
        "short": "Set thikash dhe veglash kuzhine me mbajtëse dekorative, gati për përdorim çdo ditë.",
        "description": "Seti përfshin thika për çdo nevojë dhe vegla gatimi që nuk e gërvishtin tiganin. Mbajtësja i mban të rregullta dhe i jep kuzhinës një pamje të pastër.",
        "features": ["Thika prej inoksi", "Vegla gatimi që nuk gërvishtin", "Mbajtëse e qëndrueshme", "Dorezë ergonomike"],
    },
    {
        "slug": "masazhues-kembesh", "name": "Masazhues elektrik për këmbë me ngrohje",
        "sku": "VPD-1003", "category": "kujdes-personal", "price": 8990, "sale": 5490, "stock": 15,
        "short": "Masazhues elektrik për këmbë me ngrohje dhe disa nivele intensiteti.",
        "description": "Pas një dite të gjatë, masazhuesi relakson këmbët me presion të butë dhe ngrohje. Paneli me prekje ju lejon të zgjidhni programin dhe intensitetin.",
        "features": ["Funksion ngrohjeje", "Disa programe masazhi", "Panel me prekje", "Mbulesë që hiqet dhe lahet"],
    },
    {
        "slug": "irrigator-oral", "name": "Irrigator oral me ujë, i rimbushshëm", "sku": "VPD-1004",
        "category": "kujdes-personal", "price": 3990, "sale": 2790, "stock": 3,
        "short": "Irrigator oral i rimbushshëm për pastrim të thellë mes dhëmbëve.",
        "description": "Rryma e ujit pastron aty ku furça nuk arrin. I lehtë, pa kabllo dhe me bateri të rimbushshme, i përshtatshëm edhe për udhëtime.",
        "features": ["Bateri e rimbushshme", "Disa nivele presioni", "Rezervuar uji që hiqet", "I papërshkueshëm nga uji"],
    },
    {
        "slug": "pjate-servirjeje-druri", "name": "Pjatë servirjeje druri me 4 tasa qeramike",
        "sku": "VPD-1005", "category": "shtepia", "price": 2490, "sale": None, "stock": 12,
        "short": "Pjatë servirjeje prej druri me 4 tasa qeramike për meze dhe ëmbëlsira.",
        "description": "E përsosur për mysafirë: arra, fruta, salca ose ëmbëlsira në tavolinë me një pamje elegante. Druri natyral dhe tasat qeramike lahen lehtë.",
        "features": ["Dru natyral", "4 tasa qeramike", "Dorezë për mbajtje", "Ideal për servirje"],
    },
    {
        "slug": "kane-elektrike-qelqi", "name": "Kanë elektrike qelqi Nexser 1,7 L", "sku": "VPD-1006",
        "category": "elektroshtepiake", "brand": "Nexser", "price": 3290, "sale": 2290, "stock": 30,
        "short": "Kanë elektrike qelqi 1,7 L me ndriçim dhe fikje automatike.",
        "description": "Ujë i nxehtë për çaj ose kafe brenda pak minutash. Trupi prej qelqi ju lejon të shihni nivelin e ujit, ndërsa fikja automatike e bën të sigurt.",
        "features": ["Kapacitet 1,7 L", "Fikje automatike", "Bazë rrotulluese 360°", "Filtër kundër gëlqeres"],
    },
    {
        "slug": "pasqyre-led-kozmetike", "name": "Pasqyrë kozmetike me ndriçim LED", "sku": "VPD-1007",
        "category": "dekorime", "price": 4490, "sale": 2990, "stock": 0,
        "short": "Pasqyrë kozmetike me ndriçim LED dhe tri nuanca drite.",
        "description": "Drita e njëtrajtshme LED e bën grimin dhe kujdesin e fytyrës më të lehtë. Mbështetësja e qëndrueshme e mban pasqyrën në këndin që ju duhet.",
        "features": ["Ndriçim LED me prekje", "Tri nuanca drite", "Kënd i rregullueshëm", "Karikim me USB"],
    },
    {
        "slug": "dispenzer-uji", "name": "Dispenzer uji Nexser, i ngrohtë dhe i ftohtë",
        "sku": "VPD-1008", "category": "elektroshtepiake", "brand": "Nexser", "price": 24900,
        "sale": 18900, "stock": 5,
        "short": "Dispenzer uji Nexser me ujë të ngrohtë dhe të ftohtë, me kabinet poshtë.",
        "description": "Ujë i freskët ose i ngrohtë në çdo moment, në shtëpi apo në zyrë. Kabineti poshtë shërben për gota, kapsula ose bombola rezervë.",
        "features": ["Ujë i ngrohtë dhe i ftohtë", "Bllokim sigurie për fëmijë", "Kabinet ruajtjeje", "Panel me prekje"],
    },
    {
        "slug": "mbajtese-veglash-inoks", "name": "Mbajtëse inoksi për vegla kuzhine",
        "sku": "VPD-1009", "category": "kuzhina", "price": 1990, "sale": None, "stock": 40,
        "short": "Mbajtëse inoksi për vegla kuzhine me tabaka që mbledh ujin.",
        "description": "Mban veglat e kuzhinës të rregullta dhe të thata. Inoksi nuk ndryshket dhe tabakaja poshtë mbledh ujin pas larjes.",
        "features": ["Inoks që nuk ndryshket", "Tabaka për ujin", "Ndarje për vegla", "Bazë kundër rrëshqitjes"],
    },
    {
        "slug": "cajnik-qelqi-me-filter", "name": "Çajnik qelqi me filtër inoksi 1 L",
        "sku": "VPD-1010", "category": "kuzhina", "price": 1690, "sale": None, "stock": 18,
        "short": "Çajnik qelqi 1 L me filtër inoksi për çaj gjethesh.",
        "description": "Shikoni si hapet çaji në ujë të nxehtë. Filtri prej inoksi ndan gjethet dhe hiqet lehtë për pastrim.",
        "features": ["Qelq rezistent ndaj nxehtësisë", "Filtër inoksi", "Kapacitet 1 L", "Lahet në pjatalarëse"],
    },
    {
        "slug": "furre-elektrike-nexser", "name": "Furrë elektrike Nexser 45 L me ventilim",
        "sku": "VPD-1011", "category": "elektroshtepiake", "brand": "Nexser", "price": 12900,
        "sale": 9490, "stock": 7,
        "short": "Furrë elektrike Nexser 45 L me ventilim, kohëmatës dhe dritë brenda.",
        "description": "Pjekje e njëtrajtshme për pica, mish dhe ëmbëlsira falë ventilimit. Kohëmatësi dhe termostati ju lejojnë të gatuani pa e ndjekur vazhdimisht.",
        "features": ["Kapacitet 45 L", "Ventilim për pjekje të njëtrajtshme", "Kohëmatës dhe termostat", "Dritë brenda furrës"],
    },
    {
        "slug": "fshese-dore-per-makine", "name": "Fshesë dore pa kabllo për makinë",
        "sku": "VPD-1012", "category": "shtepia", "price": 3990, "sale": None, "stock": 11,
        "short": "Fshesë dore pa kabllo, e fuqishme, për makinë dhe shtëpi.",
        "description": "E lehtë dhe e vogël, pastron shpejt ulëset e makinës, divanin ose këndet e vështira. Filtri lahet dhe përdoret sërish.",
        "features": ["Pa kabllo, e rimbushshme", "Thithje e fortë", "Filtër që lahet", "Aksesorë për kënde"],
    },
]  # fmt: skip

# Demo "Më të shiturat" order (products.ts BEST_SELLING_IDS = [3, 1, 11, 8, 6, 2]).
SOLD_COUNTS = {
    "masazhues-kembesh": 60,
    "blender-nexser": 50,
    "furre-elektrike-nexser": 40,
    "dispenzer-uji": 30,
    "kane-elektrike-qelqi": 20,
    "set-thikash-me-mbajtese": 10,
}

# web/lib/hero.ts heroSlides (all "scene" slides today).
BANNERS: list[dict[str, Any]] = [
    {
        "slug": "kuzhina", "focus": "72% 50%", "eyebrow": "Kuzhina",
        "title": "Gjithçka për kuzhinën tuaj.",
        "subtitle": "Pajisje dhe vegla që e bëjnë gatimin më të lehtë, çdo ditë.",
        "button_text": "Shiko kuzhinën", "link_url": "/kategoria/kuzhina",
    },
    {
        "slug": "shtepia", "focus": "80% 50%", "eyebrow": "Shtëpia",
        "title": "Komoditet për çdo dhomë.",
        "subtitle": "Aksesorë që e bëjnë shtëpinë tuaj më të ngrohtë dhe më të bukur.",
        "button_text": "Shiko produktet", "link_url": "/kategoria/shtepia",
    },
    {
        "slug": "dekorime", "focus": "75% 50%", "eyebrow": "Dekorime",
        "title": "Detaje që bëjnë diferencën.",
        "subtitle": "Pasqyra, vazo dhe aksesorë dekorativë për çdo stil.",
        "button_text": "Shiko dekorimet", "link_url": "/kategoria/dekorime",
    },
    {
        "slug": "kujdes-personal", "focus": "85% 50%", "eyebrow": "Pagesë në dorëzim",
        "title": "Pak relaks, çdo ditë.",
        "subtitle": "Porositni online dhe paguani kur t’ju arrijë porosia.",
        "button_text": "Shiko kujdesin personal", "link_url": "/kategoria/kujdes-personal",
    },
]  # fmt: skip

SETTINGS: dict[str, Any] = {  # web/lib/site.ts + checkout.ts
    "phone": "+383 00 000 000",
    "email": None,
    "address": "Dragobil, Malishevë",
    "delivery_fee_cents": 200,
    "free_delivery_threshold_cents": 5000,
    "delivery_cities": DEFAULT_DELIVERY_CITIES,
    "delivery_time_text": None,
    "announcement": None,
    "socials": {"facebook": None, "instagram": None, "tiktok": None},
}


def _upsert(db: Session, model: type, key: str, value: str, fields: dict[str, Any]) -> Any:
    row = db.scalar(select(model).where(getattr(model, key) == value))
    if row is None:
        row = model(**{key: value})
        db.add(row)
    for name, val in fields.items():
        setattr(row, name, val)
    return row


def seed(db: Session, now: datetime | None = None) -> dict[str, int]:
    """Upsert the demo catalogue into `db` (flushes, does not commit). Returns row counts written."""
    now = now or datetime.now(UTC)
    sale_starts = now - timedelta(days=1)
    # ~30 days ahead, to the end of that day in Kosovo (23:59:59 CET = 22:59:59 UTC).
    sale_ends = (now + timedelta(days=30)).replace(hour=22, minute=59, second=59, microsecond=0)

    categories: dict[str, Category] = {}
    for order, (slug, name, icon, blurb) in enumerate(CATEGORIES):
        categories[slug] = _upsert(
            db, Category, "slug", slug,
            {"name": name, "icon": icon, "blurb": blurb, "sort_order": order, "parent_id": None,
             "is_active": True},
        )  # fmt: skip
    db.flush()

    count = len(PRODUCTS)
    for position, data in enumerate(PRODUCTS):
        slug = data["slug"]
        is_new = db.scalar(select(Product.id).where(Product.slug == slug)) is None
        on_sale = data["sale"] is not None
        product = _upsert(
            db, Product, "slug", slug,
            {
                "name": data["name"], "sku": data["sku"], "category_id": categories[data["category"]].id,
                "brand": data.get("brand"), "price_cents": data["price"],
                "sale_price_cents": data["sale"],
                "sale_starts_at": sale_starts if on_sale else None,
                "sale_ends_at": sale_ends if on_sale else None,
                "stock_qty": data["stock"], "short_description": data["short"],
                "description": data["description"], "features": data["features"],
                "sold_count": SOLD_COUNTS.get(slug, 0), "is_active": True, "is_featured": False,
            },
        )  # fmt: skip
        if is_new:
            # Later catalogue entries are newer, as in the demo "Të rejat" list.
            product.created_at = now - timedelta(days=count - position)
        db.flush()

        db.execute(delete(ProductImage).where(ProductImage.product_id == product.id))
        urls = [f"/demo-products/{slug}.webp"] + [f"/demo-products/{slug}-{n}.webp" for n in (1, 2, 3)]
        db.add_all(
            ProductImage(product_id=product.id, url=url, alt=data["name"], sort_order=i)
            for i, url in enumerate(urls)
        )

    for order, b in enumerate(BANNERS):
        base = f"/hero/scene-{b['slug']}"
        _upsert(
            db, Banner, "title", b["title"],
            {
                "layout": "scene", "eyebrow": b["eyebrow"], "subtitle": b["subtitle"],
                "image_url": f"{base}-1493.webp", "image_url_mobile": f"{base}-960.webp",
                "image_focus": b["focus"], "tone": None, "link_url": b["link_url"],
                "button_text": b["button_text"], "sort_order": order, "starts_at": None,
                "ends_at": None, "is_active": True,
            },
        )  # fmt: skip

    for key, value in SETTINGS.items():
        _upsert(db, Setting, "key", key, {"value": value})

    db.flush()
    return {
        "categories": len(CATEGORIES),
        "products": len(PRODUCTS),
        "images": len(PRODUCTS) * 4,
        "banners": len(BANNERS),
        "settings": len(SETTINGS),
    }


def main() -> int:
    settings = get_settings()
    if settings.is_production:
        print("Refusing to seed: ENV=production. The seed is for development only.", file=sys.stderr)
        return 1
    from app.core.db import SessionLocal

    with SessionLocal() as db:
        counts = seed(db)
        db.commit()
    print("Seeded " + ", ".join(f"{n} {name}" for name, n in counts.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
