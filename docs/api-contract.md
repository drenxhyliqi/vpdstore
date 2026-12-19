# VPD Store API contract — v1.10 (2026-12-19)

Single source of truth for request/response shapes between `api/` and `web/`. Only the orchestrator
edits this file; agents propose changes in their reports. Any change after v1 bumps the version
line and lists what changed at the bottom. Shapes marked **FROZEN** are already used by
the built storefront and change only with a matching frontend change.

## Conventions
- Base path `/api/v1`. JSON keys are `snake_case`; `web/lib/api/` (types, mappers, server/browser fetchers) maps them to the camelCase types
  the components already use (`ProductCardData`, `ProductDetail`, …).
- Money: integer cents, keys end in `_cents`. Never floats, never formatted strings.
- Times: ISO 8601 UTC strings.
- Image URLs: full `https://res.cloudinary.com/<cloud>/image/upload/...` URLs, or `null` (the
  frontend shows its placeholder).
  Exception, development only: the seed script may store site-relative paths to the existing
  pre-sized files in `web/public` (`/demo-products/...`, `/hero/...`), which the loader serves
  as-is. Production data is always Cloudinary. The API never sends transformed URLs; `web/lib/image-loader.ts`
  adds the transformation per rendered width.
- Public endpoints need no cookie; browser calls to them use the default `credentials`.
- `sale_price_cents` is `null` unless the sale window is active **now** (the API decides).
  Discount % is not sent; the frontend computes it with `discountPercent()`.
- Lists: `{ "items": [...], "total": int, "page": int, "page_size": int }`. `page_size` max 48.
- Errors (every non-2xx response except 422 validation):
  ```json
  { "detail": "Albanian, safe to show the customer", "code": "out_of_stock",
    "extra": { "product_ids": [3, 7] } }
  ```
  `detail` and `code` are always present; `extra` is present only when the code defines it.
  The API raises one shared exception, `ApiError(status, code, detail, extra=None)`
  (`api/app/core/errors.py`), turned into this body by one handler registered in `main.py`;
  routers and services never build error `JSONResponse`s by hand. Codes:

  | code | status | `extra` |
  |---|---|---|
  | `not_found` | 404 | — |
  | `out_of_stock` | 409 | `{ "product_ids": [int] }` |
  | `price_changed` | 409 | `{ "product_ids": [int] }` |
  | `rate_limited` | 429 | — (plus a `Retry-After` header) |
  | `invalid_status_transition` | 409 | `{ "from": str, "to": str }` |
  | `unauthorized` | 401 | — |
  | `forbidden` | 403 | — |
  | `method_not_allowed` | 405 | — (plus the `Allow` header) |
  | `idempotency_conflict` | 409 | — (same `Idempotency-Key`, different body) |
  | `bad_request` | 400, 413, 415, other 4xx without a more specific code | — |
  | `internal_error` | 500 | — |

  `Retry-After` is set with `ApiError(..., retry_after=seconds)`. Error responses never carry
  `Cache-Control: public`. Usage: `raise not_found("...")`,
  `raise ApiError(409, "out_of_stock", "...", extra={"product_ids": [3]})`.
  New codes are added to this table first. Unhandled exceptions return 500
  `{ "detail": "Ndodhi një gabim. Provoni përsëri.", "code": "internal_error" }` and are logged;
  stack traces never reach the client. Validation errors keep FastAPI's 422 shape `{"detail": [{type, loc, msg}]}` (no `input`/`ctx`), at most 50 items; an undecodable JSON body → 422 `json_invalid` at `loc: ["body"]`.
  Unknown routes → 404 `not_found`; wrong method → 405 `method_not_allowed`.
  **Every** response, including 500s, carries the CORS headers for an allowed origin, so the
  browser can always read the body (a 500 must never look like a network failure).
- CORS: origins from `WEB_ORIGIN` only, with credentials. Allowed methods
  `GET, POST, PUT, PATCH, DELETE, OPTIONS`; allowed request headers `Content-Type`,
  `Idempotency-Key`, `X-Requested-With`. Nothing else. Exposed response headers: `Retry-After` (read by checkout on 429).
- Request bodies are capped at **64 KiB** (`Content-Length` or streamed size) → 413 `bad_request`,
  before any validation. Validation errors (422) never echo the submitted `input`: each item in
  `detail` is `{type, loc, msg}` only. Non-finite numbers (`NaN`, `Infinity`, `1e400`) and invalid
  unicode in a body → 422, never 500.
- Input limits (violations → 422 unless noted): text query params (`q`, `brand`, `category`)
  reject NUL bytes and control characters; `q` ≤ 200 chars, `brand` ≤ 100, `category` ≤ 140;
  `min_price`/`max_price` integers 0 … 100 000 000 (1 000 000 €); `page` 1 … 10 000.
  Search text: the client collapses runs of ordinary spaces to one and trims before sending; tabs,
  newlines and other control characters are rejected (422).
  Slugs match `^[a-z0-9]+(?:-[a-z0-9]+)*$` — products max 220 chars, categories max 140 — enforced
  by a DB CHECK and the column length; a `{slug}` path segment that doesn't match → 404 `not_found` (never a 500).
- `/docs`, `/redoc` and `/openapi.json` exist only when `ENV` ≠ `production` (404 in production).
- Public GET responses send `Cache-Control: public, max-age=60` (the browser→API calls from search
  and filters benefit; Next's own cache is controlled by `next.revalidate`/tags).

## Catalogue (backend-engineer)

`ProductCard`
```json
{ "id": 1, "slug": "blender-nexser", "name": "Blender Nexser 1,5 L",
  "price_cents": 3990, "sale_price_cents": 2990, "in_stock": true,
  "image_url": "https://res.cloudinary.com/...", "image_url_2": null }
```

`ProductDetail` = `ProductCard` +
```json
{ "sku": "VPD-1001", "category": { "slug": "kuzhina", "name": "Kuzhina" },
  "breadcrumbs": [{ "slug": "kuzhina", "name": "Kuzhina" }],
  "brand": null, "stock_qty": 24, "short_description": "...", "description": "markdown",
  "features": ["..."], "images": [{ "url": "...", "alt": "..." }],
  "sale_ends_at": "2026-12-31T22:59:59Z", "related": [ProductCard] }
```
Decision D4: `short_description` is a nullable `TEXT` column (≤ 300 chars, plain text, `null` →
the page omits it). `features` is a `JSONB` column holding an array of strings, `NOT NULL DEFAULT
'[]'`, validated by Pydantic as `list[str]` (≤ 20 items, each 1–200 chars, trimmed). Sent as `[]`
when empty, never `null`.

`Category`: `{ "id", "slug", "name", "image_url", "icon", "blurb", "children": [Category] }`.
`icon` is `null` or one of `kitchen`, `home`, `garden`, `decor`, `care`, `appliances` (the
`CategoryIcon` set in `web/lib/site.ts`); `blurb` is a nullable one-line hint for the menu.

| Method | Path | Response |
|---|---|---|
| GET | `/categories` | `Category[]` tree, active only |
| GET | `/products?category=&q=&on_sale=&in_stock=&brand=&min_price=&max_price=&sort=&page=&page_size=` | list of `ProductCard`; `sort` ∈ `newest`, `price_asc`, `price_desc`, `best_selling`, `discount`, `relevance` |
| GET | `/products/{slug}` | `ProductDetail` or 404 |
| GET | `/products/slugs` | `[{ "slug", "updated_at" }]` for `generateStaticParams` and the sitemap |
| GET | `/home` | `{ "banners": Banner[], "sale": ProductCard[], "newest": ProductCard[], "best_selling": ProductCard[], "top_categories": Category[] }` (max 12 products each) |
| GET | `/search/suggest?q=` | `{ "products": ProductCard[≤6], "categories": [{ "slug", "name" }] }` |
| GET | `/settings/public` | `{ "phone": str, "email": str|null, "address": str, "delivery_fee_cents": int, "free_delivery_threshold_cents": int, "delivery_cities": [str], "delivery_time_text": str|null, "announcement": str|null, "socials": { "facebook": str|null, "instagram": str|null, "tiktok": str|null } }` |

`/products` details: `min_price`/`max_price` are integer **cents** compared with the effective
price (sale price while the sale is active). Defaults: `sort=newest`, `page=1`, `page_size=24`
(clients send them explicitly anyway). An unknown or inactive `category` slug → 404 `not_found`.
`sort=relevance` (for `/kerko`) orders by the same ranking as `/search/suggest`: name starts with
the query, then a word starts with it, then trigram word similarity, then `id` descending. Without `q` it
behaves exactly like `newest` (no error). The default sort stays `newest`.
Nullable: `brand`, `image_url`, `image_url_2`, image `alt`, `short_description`, `sale_ends_at`.
`ProductDetail.category` is never null.

`Banner` (mirrors the three slide kinds in `web/lib/hero.ts`):
```json
{ "id": 1, "layout": "scene", "eyebrow": "Kuzhina", "title": "Gjithçka për kuzhinën tuaj.",
  "subtitle": "Pajisje dhe vegla…", "image_url": "/hero/scene-kuzhina-1493.webp",
  "image_url_mobile": "/hero/scene-kuzhina-960.webp", "image_focus": "72% 50%", "tone": null,
  "link_url": "/kategoria/kuzhina", "button_text": "Shiko kuzhinën" }
```
`layout` ∈ `image` (photo only; `title` is its alt text), `scene` (photo + text overlay), `promo`
(no photo; coloured panel, `tone` ∈ `red`, `ink`, `light`). Text fields are nullable except `title`.
`image_url` is required for `image`/`scene` and `null` for `promo`. `/home` returns only banners that
are active and inside their `starts_at`/`ends_at` window, ordered by `sort_order`.

## Commerce (commerce-engineer)

**POST `/cart/quote`**
Request: `{ "items": [{ "product_id": 1, "quantity": 2 }] }` (max 50 lines; quantity 1–10).
Response:
```json
{ "lines": [{ "product_id": 1, "slug": "...", "name": "...", "image_url": "...",
              "unit_price_cents": 2990, "regular_price_cents": 3990, "quantity": 2,
              "available_qty": 24, "line_total_cents": 5980,
              "issue": null }],
  "subtotal_cents": 5980, "delivery_fee_cents": 0, "total_cents": 5980,
  "free_delivery_threshold_cents": 5000 }
```
`issue` ∈ `null`, `"unavailable"` (inactive, deleted, unknown id, or in a hidden category:
`quantity`, `available_qty`, `line_total_cents` are 0; for an unknown id `slug`/`name` are `""`
and `image_url` null, so the client keeps its own name), `"insufficient_stock"` (`quantity`
clamped to `available_qty`, which may be 0). `"price_changed"` is reserved and currently never
sent: orders are always priced from the DB at commit. `subtotal_cents` counts only what can be
bought now. The quote accepts an empty `items` list (orders need ≥ 1 line). Duplicate ids are
merged in first-seen order; a merged quantity above 10 → 422. Quote never reserves stock.

**POST `/orders`** — **FROZEN** request (sent by `web/lib/checkout.ts`):
```json
{ "full_name": "str", "phone": "str (may start with +)", "email": "str|null", "city": "str",
  "address": "str", "note": "str|null", "website": "honeypot, must be empty",
  "items": [{ "product_id": 1, "quantity": 2 }] }
```
- **Idempotency (required header, enforced by the backend in PostgreSQL):**
  `Idempotency-Key: <UUID v4>`. Rules (decision 2026-12-17, "cart only"):
  - **Client:** the key is a random UUID (never derived from the cart contents), bound to the
    current cart. It stays the same while the cart is unchanged — editing the customer form does
    **not** create a new key. Changing the cart (lines or quantities) creates a new key. After a
    201 the cart is cleared and the key is retired; the next checkout always starts with a new key,
    even for identical contents. Stored in sessionStorage next to a fingerprint of the cart lines.
  - **Server:** the key and a SHA-256 of the canonical request (normalised phone, trimmed fields,
    merged and sorted items, honeypot excluded) are stored on the order; the key is unique and kept
    for the life of the order. The order transaction first takes a transaction-scoped advisory lock
    on the key, so concurrent requests with one key are serialised. Then: key unknown → create the
    order; key known + same hash → return the original 201 body unchanged, create nothing, touch no
    stock, send no email; key known + different hash (e.g. edited address) → 409
    `idempotency_conflict`. Missing or malformed key → 422. Requests that create no order (422,
    409 stock, 429, honeypot) store no key, so the customer can fix and resend with the same key.
  - On 409 `idempotency_conflict` the client keeps the key and tells the customer the order was
    most likely already placed and to call the store; it never switches to a new key by itself.
- **Emails:** only a newly created order (not a replay, honeypot, 409 or 422) schedules, after the
  commit, a customer confirmation (if `email` was given) and a store alert. They run in a background
  task with one attempt and no retry; an email failure never changes the 201. The store alert goes to
  the private setting `store_notify_email` (never part of `/settings/public`; edited by admin in
  Wave 3), falling back to the env `STORE_NOTIFY_EMAIL`. With no `RESEND_API_KEY`, nothing is sent.
  Customer emails (order confirmation and status emails together) are capped at 3 per recipient
  address per 24 h, per API process; above the cap only the customer email is skipped.
- Checkout **never retries automatically.** On status 0 (network/timeout) or 500 the outcome is
  unknown: show that the order may have gone through, keep the form and the same key, and let
  the customer retry manually (safe because of the key) or call the store.
- 201 `{ "order_number": "VPD-2026-000123", "total_cents": 5980 }`. The year in the number is the
  order's creation year in **Europe/Belgrade** time.
- 409 `out_of_stock` / `price_changed` (checkout sends the customer back to the cart)
- 429 `rate_limited` (5/minute per IP, sliding window). Every 422 (body, key, phone, city) is
  decided before the limit and does not count; honeypot hits and 409s do.
- The honeypot answers exactly like a real order would for the same items: fake 201 only when the
  items are orderable, otherwise the same 409 `out_of_stock`.
- Customer confirmation emails are capped per recipient address (see Emails); the order itself is
  never refused because of the cap.
- 422 validation: city must be in `delivery_cities`; phone must match what checkout accepts —
  Kosovo mobile `4[3-9]` + 6 digits or landline `[23]` + 7 digits, prefixed `0`, `+383` or `00383`,
  after removing spaces, `-`, `.`, `(`, `)`, `/` (same rule as `PHONE_RE` in `web/lib/checkout.ts`).
  The API stores it normalised as `+383…`.
- Decision D5, honeypot: when `website` is non-empty the API runs the same validation, then returns
  the same 201 shape with an order number that looks real (`VPD-<year>-<6 random digits>`, not taken
  from the order sequence) and `total_cents` from a read-only quote. It **never** creates an order,
  locks or reduces stock, writes history, or sends email. The attempt counts toward the rate limit
  and is logged at INFO with the IP hash. Response time should not differ noticeably.
`full_name` is stored as `Order.customer_name`. Prices come only from the DB.

Order statuses: `new → confirmed → shipped → delivered`; `cancelled` from `new|confirmed|shipped`
(restocks). The transition rules live in `api/app/services/orders.py` (commerce) and admin calls them.

## Storefront URLs
Category pages: `/kategoria/<root-slug>[/<child-slug>…]` (cumulative path of slugs, root first, as
the breadcrumbs build them); the API filter uses only the last slug (`?category=<leaf>`). Product
pages: `/produkti/<slug>`. Search: `/kerko?q=`. Offers: `/ofertat`.

## Admin (admin-engineer) — outline, detailed before Phase 4 starts
All under `/admin`. Every route except `POST /admin/auth/login` requires the session cookie
`vpd_admin`: host-only on the API host, `httpOnly`, `Secure` when `ENV=production`,
`SameSite=Lax`, `Path=/`. No cookie / bad token → 401 `unauthorized`; wrong role → 403 `forbidden`.
Browser calls use `credentials: "include"`. Decision D1: there is no Next.js middleware; the admin
shell calls `GET /admin/auth/me` → `{ "id", "email", "name", "role" }` and shows login on 401.
Works on `www.<domain>` + `api.<domain>`; not on Vercel preview URLs.
`POST /admin/auth/login|logout`, `GET /admin/auth/me`, CRUD `/admin/products|categories|banners`,
`POST /admin/uploads/signature`, `GET /admin/orders`, `GET /admin/orders/{id}`,
`PATCH /admin/orders/{id}/status`, `GET /admin/dashboard`, `GET|PUT /admin/settings`.
Every write triggers revalidation of the affected cache tags (see CLAUDE.md).

## Revalidation (frontend-engineer owns the handler, admin-engineer calls it)
`REVALIDATE_SECRET` must be ≥ 32 characters on both sides; the handler rejects every request
(401) when its secret is shorter. Tags are ≤ 256 chars and match the CLAUDE.md tag list.
`POST {REVALIDATE_URL}` with header `x-revalidate-secret: <REVALIDATE_SECRET>` and body
`{ "tags": ["products", "product:blender-nexser"] }` → 200 `{ "revalidated": [...] }`, 401 on a bad secret.

## Decisions recorded in v1
D1 no Next.js middleware · D2 category page 1 is ISR, filters/sort/pages via browser → API ·
D3 banners from DB, promos/brands/featured tiles stay in `web/lib/` · D4 `short_description` +
`features` JSONB · D5 honeypot fake success.

## Changelog
- v1.10: 64 KiB body cap → 413, 422 without `input` echo, non-finite numbers → 422; all 422s before the rate limit; honeypot mirrors stock errors; Europe/Belgrade order year; per-recipient email cap.
- v1.9: order emails (when they are sent, no retry), private `store_notify_email` setting.
- v1.8: quote line details (`unavailable`/`insufficient_stock`/unknown id, `price_changed` reserved), empty quote allowed, merged qty > 10 → 422, rate-limit order of checks, storefront URL scheme.
- v1.7: `bad_request` code; slug max 220 (products) / 140 (categories); search whitespace rule; idempotency is cart-only, keys retired after success, server enforcement with advisory lock + request hash, keys kept for the life of the order.
- v1.6: CORS on every response incl. 500, method/header allow-lists, `method_not_allowed` / `idempotency_conflict` / `internal_error` codes, input limits, slug format, docs off in production, `Idempotency-Key` + no-auto-retry checkout rule, revalidate secret ≥ 32 chars and tag length.
- v1.5: wording only — relevance tie-break is `id` descending; `retry_after`; errors never publicly cached.
- v1.4: shared error body with optional `extra`, code table, `internal_error`; `sort=relevance`.
- v1.1: dev seed may use site-relative `web/public` image paths.
- v1.3: /products price units, defaults, unknown category 404, nullability; phone rule matches checkout; client lives in `web/lib/api/`.
- v1.2: Banner gains `layout`, `eyebrow`, `image_focus`, `tone` to match the built hero slider.
