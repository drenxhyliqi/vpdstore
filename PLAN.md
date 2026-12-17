# VPD Store — Online Shop: Build Plan

Reference for layout and features: rimida.com (Albanian-language Kosovo store). We copy the *shape* (header with search + cart, category menu, sale section, product tabs, discount badges, trust blocks, FAQ footer), not its content or branding.

## 1. Decisions (fixed)

| Topic | Decision |
|---|---|
| Frontend | Next.js 15 (App Router) + TypeScript + Tailwind CSS + shadcn/ui |
| Backend | FastAPI (Python 3.12) + SQLAlchemy 2 + Alembic + Pydantic v2 |
| Database | PostgreSQL 16 (with `unaccent` + `pg_trgm` extensions for search) |
| Images | Cloudinary (signed uploads from the admin panel; `next/image` with Cloudinary loader) |
| Email | Resend (order confirmation to customer, new-order alert to store, status updates) |
| Payment | **Cash on delivery only** (Pagesa në dorëzim) |
| Customers | **Guest checkout only** — no accounts. Wishlist kept in the browser (localStorage) |
| Products | Added **manually** by staff in the admin panel |
| Language / currency | Albanian UI, EUR, display format `9,99 €` |
| Brand | Red `#E11218`, deep red `#9C070D`, white; VPD STORE logo; font Inter |

## 2. Repository layout

```
vpd-shop/
├── CLAUDE.md                 # conventions for Claude Code
├── PLAN.md                   # this file
├── docker-compose.yml        # postgres + api + web for local dev
├── .env.example
├── api/                      # FastAPI
│   ├── app/
│   │   ├── main.py
│   │   ├── core/             # config (pydantic-settings), security, db session
│   │   ├── models/           # SQLAlchemy models
│   │   ├── schemas/          # Pydantic schemas
│   │   ├── routers/
│   │   │   ├── public/       # catalog, cart pricing, checkout
│   │   │   └── admin/        # auth, products, categories, orders, banners, settings, uploads
│   │   ├── services/         # pricing, orders, email (Resend), cloudinary, search
│   │   └── emails/           # Jinja2 HTML templates (Albanian)
│   ├── alembic/
│   ├── tests/
│   └── pyproject.toml
└── web/                      # Next.js
    ├── app/
    │   ├── (shop)/           # public storefront
    │   └── admin/            # admin panel (same app, protected)
    ├── components/
    ├── lib/                  # api client, formatters, cart store
    └── package.json
```

## 3. Data model

All money is stored as **integer cents** (`price_cents`). Never floats.

**Category** — id, name, slug, parent_id (nullable, for subcategories), image_url, sort_order, is_active.

**Product** — id, name, slug, sku, description (rich text/markdown), category_id, brand (nullable), price_cents, stock_qty, is_active, is_featured, created_at, updated_at.
- Sale fields: `sale_price_cents`, `sale_starts_at`, `sale_ends_at` (nullable). A product is "on sale" only while now is inside the window. This matches how VPD runs dated offers (e.g. "Ofertat e Festave, deri më 13 dhjetor").
- Discount % is **computed**, never stored: `round((price - sale) / price * 100)`.
- `sold_count` (updated when orders are delivered) for the "Më të shiturat" tab.

**ProductImage** — id, product_id, cloudinary_public_id, url, alt, sort_order.

**Promotion** (optional, phase 4) — id, name ("Ofertat e Festave"), slug, starts_at, ends_at, banner_image, is_active; many-to-many with products. Powers a "Fletushka / Ofertat" page like Rimida's flyer link.

**Banner** — id, title, subtitle, image_url (desktop), image_url_mobile, link_url, button_text, sort_order, starts_at, ends_at, is_active. Homepage hero slider.

**Order** — id, order_number (`VPD-2026-000123`), status, customer_name, phone, email (optional), city, address, note, subtotal_cents, delivery_fee_cents, total_cents, payment_method (`cod`), created_at, updated_at, ip_hash.

**OrderItem** — id, order_id, product_id, product_name, sku, unit_price_cents, quantity, line_total_cents. Name and price are **snapshotted** so later edits don't change old orders.

**OrderStatusHistory** — id, order_id, from_status, to_status, changed_by, note, created_at.

**AdminUser** — id, email, password_hash (argon2), name, role (`owner` | `staff`), is_active.

**Setting** (key/value) — store phone, email, address, delivery fee, free-delivery threshold, delivery cities list, store-notification email, announcement bar text.

### Order status flow

```
E RE (new) → E KONFIRMUAR (confirmed, staff called the customer) → NË DËRGESË (shipped) → E DORËZUAR (delivered)
                ↘ E ANULUAR (cancelled) — allowed from new/confirmed/shipped; restocks items
```

Stock is decremented when the order is **created** (inside one DB transaction with `SELECT … FOR UPDATE` on the product rows), and restored on cancel.

## 4. Backend API (FastAPI)

Prefix everything with `/api/v1`. Public routes need no auth; admin routes need a JWT in an httpOnly cookie.

### Public
| Method | Path | Purpose |
|---|---|---|
| GET | `/categories` | Category tree (active only) |
| GET | `/products` | List with `category`, `q`, `on_sale`, `min_price`, `max_price`, `sort` (`newest`, `price_asc`, `price_desc`, `best_selling`, `discount`), `page`, `page_size` |
| GET | `/products/{slug}` | Product detail + images + related products |
| GET | `/home` | One call for the homepage: banners, sale products, featured, newest, best-selling, top categories |
| GET | `/search/suggest?q=` | Typeahead (top 6 products + matching categories) |
| POST | `/cart/quote` | Body: `[{product_id, qty}]` → recalculated prices, stock warnings, delivery fee, total. Frontend never trusts its own prices |
| POST | `/orders` | Create COD order (validates stock + prices server-side), sends emails, returns order_number |
| GET | `/settings/public` | Phone, address, delivery fee, cities, announcement text |

### Admin
| Method | Path | Purpose |
|---|---|---|
| POST | `/admin/auth/login`, `/admin/auth/logout`, GET `/admin/auth/me` | Session |
| CRUD | `/admin/products`, `/admin/categories`, `/admin/banners`, `/admin/promotions` | Catalogue |
| POST | `/admin/uploads/signature` | Returns Cloudinary signed-upload params (folder `vpd/products`) |
| GET | `/admin/orders` | Filter by status, date, search by phone/name/order number |
| GET | `/admin/orders/{id}` | Detail |
| PATCH | `/admin/orders/{id}/status` | Change status (+ optional customer email) |
| GET | `/admin/dashboard` | Today's orders, revenue this week, low-stock list |
| GET/PUT | `/admin/settings` | Store settings |

### Search
Use Postgres `unaccent` + `pg_trgm` so customers who type without Albanian letters still find products: `cajnik` → **çajnik**, `peme` → **pemë**, `tenxhere` → **Tenxhere Qelqi**. Index: `GIN (unaccent(lower(name)) gin_trgm_ops)`.

### Security / abuse
- Rate-limit `POST /orders` (e.g. `slowapi`: 5/minute per IP) and add a hidden honeypot field.
- Validate Kosovo phone numbers: `+383 4X XXX XXX` / `04X XXX XXX` (also accept +355 / +389 if you deliver to AL/MK later).
- CORS: only the web origin. Admin cookie: `httpOnly`, `Secure`, `SameSite=Lax`.
- Passwords with argon2 (`argon2-cffi`). First owner account created by a CLI command (`python -m app.cli create-admin`), never seeded in code.
- Cloudinary API secret and Resend key live only in the API's env — never in the Next.js bundle.

## 5. Emails (Resend)

Send from `porosi@<your-domain>` after verifying the domain in Resend (add the DNS records it gives you).

| Trigger | To | Subject (Albanian) |
|---|---|---|
| Order created | Customer (if email given) | `Porosia juaj VPD-2026-000123 u pranua` |
| Order created | Store inbox | `Porosi e re: VPD-2026-000123 — 54,90 €` |
| Status → confirmed / shipped / cancelled | Customer (if email) | `Porosia juaj është konfirmuar` / `…është nisur` / `…është anuluar` |

Templates: Jinja2 HTML with the red header + white logo, order table, total, delivery address, "Pagesa bëhet në dorëzim", store phone. Send emails in a FastAPI `BackgroundTask` so checkout doesn't wait on Resend; log failures, never fail the order because an email failed.

Because email is optional and most customers in Kosovo order by phone, the store alert email (and the admin dashboard) is what staff rely on. Optional later: a Viber/WhatsApp or SMS notification.

## 6. Storefront pages (Next.js)

Use Server Components for catalogue pages (fast, SEO-friendly) with ISR (`revalidate: 60`), and on-demand revalidation (`revalidateTag`) called by the API when admin edits a product.

| Route | Content |
|---|---|
| `/` | Announcement bar → header → hero banner slider → "Kategoritë më të kërkuara" tiles → **ZBRITJE** carousel → featured promo blocks → product tabs **Të fundit / Më të shiturat / Zbritje** with "Shfaq më shumë" → trust blocks (Produkte origjinale, Dërgesë e shpejtë, Pagesë në dorëzim, Mbështetje) → footer |
| `/kategoria/[...slug]` | Breadcrumbs, subcategory chips, filters (price range, on sale, in stock, brand), sort, grid, pagination |
| `/produkti/[slug]` | Image gallery (zoom), name, SKU, price / sale price / −% badge, sale countdown if `sale_ends_at` within 7 days, stock status, qty + **Shto në shportë**, **Bli tani**, description, related products |
| `/kerko?q=` | Search results (same grid + filters) |
| `/ofertat` | Current sale products (and promotions in phase 4) |
| `/shporta` | Cart: items, qty, remove, delivery fee, "edhe X € për dërgesë falas", **Vazhdo me porosinë** |
| `/porosia` | Checkout form: Emri e mbiemri, Telefoni, Email (opsional), Qyteti (select), Adresa, Shënim; summary; "Pagesa në dorëzim"; **Konfirmo porosinë** |
| `/porosia/sukses/[orderNumber]` | Thank-you page with order number and "Do t'ju kontaktojmë në telefon për konfirmim" |
| `/lista-e-deshirave` | Wishlist (localStorage) |
| `/faq/[slug]`, `/rreth-nesh`, `/kushtet`, `/privatesia`, `/kontakti` | Static pages (MDX files in repo) |

### Header (as on Rimida)
Top bar: phone, "Dërgesë brenda 24 orësh në Kosovë", social links. Main bar: logo · search with typeahead · wishlist count · cart count + total. Below: "Të gjitha kategoritë" mega-menu + main category links. Mobile: hamburger drawer, sticky bottom cart button.

### Product card
Image (hover shows 2nd image) · red `−33%` badge · name (2 lines max) · old price struck through + sale price in red · "Shto në shportë" · heart icon. Out of stock → grey "E shitur" badge and disabled button.

### Cart state
Zustand store persisted to localStorage (`{product_id, qty}` only). Every time the cart or checkout page opens, call `POST /cart/quote` to get fresh prices and stock.

### SEO
`generateMetadata` per product/category, Open Graph image from Cloudinary, `sitemap.ts`, `robots.ts`, Product JSON-LD (price, availability, `priceCurrency: EUR`).

## 7. Admin panel (`/admin`)

Same Next.js app, protected by middleware that checks the session cookie via `/admin/auth/me`.

- **Paneli** — today's orders, new orders waiting, revenue (7/30 days), low stock (< 5).
- **Porositë** — table with status tabs (E re / E konfirmuar / Në dërgesë / E dorëzuar / E anuluar), search by phone/name/number; detail page with items, customer, status buttons, status history, **Printo** (printable delivery slip).
- **Produktet** — table with search, category filter, inline stock edit; form: name, slug (auto), SKU, category, brand, price, sale price + start/end dates, stock, active/featured toggles, description editor, **drag-and-drop image upload** straight to Cloudinary (signed), reorder images.
- **Kategoritë** — tree with drag reorder, image.
- **Banerat** — hero slides with desktop + mobile image and schedule.
- **Ofertat** (phase 4) — promotion with date range, pick products, bulk-set sale % (e.g. −20% on all selected).
- **Cilësimet** — delivery fee, free-delivery threshold, cities, store contact, notification email, announcement bar.
- **Përdoruesit** (owner only) — staff accounts.

## 8. Environment variables

```
# api/.env
DATABASE_URL=postgresql+psycopg://vpd:vpd@localhost:55432/vpd
JWT_SECRET=...
WEB_ORIGIN=http://localhost:3000
RESEND_API_KEY=...
EMAIL_FROM="VPD Store <porosi@yourdomain.com>"
STORE_NOTIFY_EMAIL=...
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
REVALIDATE_URL=http://localhost:3000/api/revalidate
REVALIDATE_SECRET=...

# web/.env.local
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=...
REVALIDATE_SECRET=...
```

## 9. Hosting (suggested)

| Part | Option |
|---|---|
| Next.js | Vercel (free/hobby to start) |
| FastAPI | Railway, Render or Fly.io (Docker image from `api/Dockerfile`) |
| Postgres | Neon or the same provider as the API; daily backups on |
| Domain | Point `www` to Vercel, `api.` to the API host; add Resend DNS records |

Put the API in an EU region (Frankfurt) to be close to Kosovo.

## 10. Build phases (one Claude Code session each)

Each phase ends with: tests passing, `docker compose up` working, and a commit.

**Phase 0 — Scaffold**
Monorepo, docker-compose (postgres), FastAPI skeleton with health check, Alembic, Next.js with Tailwind + shadcn/ui, brand tokens, Inter font, `.env.example`, CLAUDE.md.

**Phase 1 — Catalogue backend**
Models + migrations (categories, products, images, settings), public read endpoints, search with unaccent/trigram, seed script with ~15 demo products in 4 categories, pytest tests.

**Phase 2 — Storefront**
Header, footer, home page sections, category page with filters/sort/pagination, product page, search page with typeahead, product card, price formatting (`9,99 €`), mobile layout.

**Phase 3 — Cart & checkout**
Zustand cart, `/cart/quote`, cart page, checkout form with validation (zod + react-hook-form), `POST /orders` with transactional stock decrement, success page, Resend emails (customer + store), rate limit + honeypot, tests for stock race and price tampering.

**Phase 4 — Admin panel**
Admin auth, create-admin CLI, products CRUD with Cloudinary signed upload, categories, banners, orders list/detail/status flow with emails, dashboard, settings, print slip, promotions + bulk discount.

**Phase 5 — Polish & launch**
SEO (metadata, sitemap, JSON-LD), static pages (FAQ: Pagesat, Kthimet, Garancia, Dërgesa, Porositë; Kushtet; Privatësia), 404/500 pages, Lighthouse pass, on-demand revalidation, Dockerfiles, deploy, Resend domain verification, backups.

## 11. Claude Code prompts (copy one per session)

> **Phase 0:** Read PLAN.md and CLAUDE.md. Do Phase 0 only: scaffold the monorepo exactly as in section 2, with docker-compose running Postgres 16, a FastAPI app with `/api/v1/health`, Alembic configured, and a Next.js 15 TypeScript app with Tailwind and shadcn/ui using the brand colours. Add `.env.example` files. Stop when `docker compose up` starts everything and the web page shows "VPD Store".

> **Phase 1:** Read PLAN.md. Do Phase 1: implement the data model from section 3 (categories, products, product images, settings) with Alembic migrations, the public endpoints from section 4, unaccent + trigram search, and a seed script with demo products. Write pytest tests for listing, filtering, sale-window logic and search without Albanian letters.

> **Phase 2:** Read PLAN.md. Do Phase 2: build the storefront pages and components from section 6 (not cart/checkout yet), modelled on rimida.com's layout, in Albanian, mobile-first.

> **Phase 3:** Read PLAN.md. Do Phase 3: cart, quote endpoint, checkout, order creation with stock locking, success page, Resend emails per section 5, rate limiting and honeypot. Add tests that two simultaneous orders can't oversell and that client-sent prices are ignored.

> **Phase 4:** Read PLAN.md. Do Phase 4: the admin panel from section 7 with Cloudinary signed uploads and the order status flow from section 3.

> **Phase 5:** Read PLAN.md. Do Phase 5: SEO, static pages, error pages, Dockerfiles and a DEPLOY.md for Vercel + Railway/Render + Neon.

## 12. Things to prepare yourself

- Domain name, and access to its DNS (for Vercel, API and Resend).
- Resend account (verify domain) and Cloudinary account (free tier is enough to start).
- Delivery: list of cities, delivery fee, free-delivery threshold, delivery time text.
- Texts for FAQ, terms, privacy, returns and warranty.
- Product photos on white or clean backgrounds, ideally square 1200×1200.
- Store phone, email, address, social links, opening hours.