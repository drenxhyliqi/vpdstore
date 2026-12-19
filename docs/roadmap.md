# VPD Store roadmap (multi-agent)

Status 2026-12-17: storefront built on demo data; API at Phase 0. Agents: see `.claude/agents/` and
the ownership table in `CLAUDE.md`. "∥" = can run in parallel (separate worktrees).

## Wave 0 — Orchestrator, before any agent runs
- [x] Commit the iPhone overflow fix (`web/app/globals.css`) on its own.
- [x] Decisions D1–D5 approved; `docs/api-contract.md` frozen as v1.
- [x] `API_INTERNAL_URL` (server-side, Docker: `http://api:8000/api/v1`) next to `NEXT_PUBLIC_API_URL`.
- [x] Global Cloudinary image loader; Vercel's image optimizer unused.
- [x] `ENV` setting, comma-separated `WEB_ORIGIN` for CORS with credentials, production refuses the
      default `JWT_SECRET`; cookie/subdomain rules documented in CLAUDE.md.
- [x] Dedicated `vpd_test` database + `TEST_DATABASE_URL`.

## Wave 1 — Catalogue foundation (Phase 1)
| # | Task | Agent | Depends on |
|---|---|---|---|
| 1.1 | Models + migration: Category, Product, ProductImage, Setting, Banner; search index | backend | Wave 0 |
| 1.2 | Postgres test fixtures (`conftest.py`) | backend | 1.1 |
| 1.3 | Public endpoints: categories, products (filters/sort/pages), product detail, slugs, home, settings, search suggest | backend | 1.1 |
| 1.4 | Seed script from the current demo catalogue | backend | 1.1 |
| 1.5 ∥ | `web/lib/api.ts` typed client + mappers, `/api/revalidate` handler — built against the contract with fixtures, no API needed | frontend | contract v1 |
| 1.6 ∥ | Commerce models + migration (Order, OrderItem, StatusHistory, order-number sequence) | commerce | 1.1 merged (migration chain) |
| 1.7 | Review of Wave 1: contract check, N+1, search, sale window | qa | 1.3, 1.4 |

## Fix batch 1.9 — from the Wave 1 QA review (docs/reviews/2026-12-17-wave1.md)
| # | Task | Agent |
|---|---|---|
| 1.9a | 500s readable cross-origin, bad input → 422/404 not 500, `lower(sku)` index + slug CHECK (migration 0004, validates first), `method_not_allowed`, CORS allow-lists, docs off in production, stronger tests | backend |
| 1.9b | Types to contract v1.6, `Idempotency-Key` + ambiguous-failure handling in checkout, revalidate secret/tag limits, safe image loader + URL sanitising, `categories` tag on category fetch | frontend |
Deferred: M7 (unbounded `/products/slugs`, 1-char `q`, `brand` index) — revisit before launch.

## Wave 2 — Storefront on real data (Phase 2) ∥ Commerce API (Phase 3 backend)
| # | Task | Agent | Depends on |
|---|---|---|---|
| 2.1 | Home, product page, header categories, footer/settings from the API (ISR + tags); delete demo data modules (keep `web/public/demo-products/` for the dev seed until real products exist) | frontend | 1.3–1.5 |
| 2.2 | `/kategoria/[...slug]` (ISR page 1, client-side filters/sort/pages), `/kerko`, typeahead, `/ofertat` | frontend | 2.1 |
| 2.3 ∥ | `POST /cart/quote`, `POST /orders` (row locks, idempotency via migration 0005, rate limit, honeypot), transition service, race + idempotency tests | commerce | 1.6 |
| 2.4 | Resend emails + Albanian templates | commerce | 2.3 |
| 2.5 | Cart page + checkout use `/cart/quote` and real `/orders`; remove fake-order fallback | frontend | 2.3 |
| 2.6 | Review: money/stock/race, no fake paths, `next build` route table | qa | 2.2, 2.5 |

## Fix batch 2.7 — from the Wave 2 QA review (docs/reviews/2026-12-17-wave2.md)
Approved by the user 2026-12-19: all important + minor incl. M6; order year in Europe/Belgrade;
brand filter after launch; push after 2.7. W2-I4 goes to 4.3; W2-M7 (ISR stock up to 1 h old) accepted.

| # | Task | Owner |
|---|---|---|
| 2.7a | W2-I1 validation handler, W2-I2 64 KiB body cap, W2-I3 app logging, W2-I5 root test guards | backend |
| 2.7b | W2-M1 city before limit, W2-M2 honeypot mirrors 409, W2-M6 per-recipient email cap, Belgrade order year | commerce |
| 2.7c | W2-M3 honeypot field rename, W2-M4 canonical on / and product, W2-M5 success page validation | frontend |

## Wave 3 — Admin (Phase 4)
| # | Task | Agent | Depends on |
|---|---|---|---|
| 3.0 | Detail the admin section of the contract | orchestrator | Wave 2 |
| 3.1 | AdminUser model + migration **0006** (0004 = fix batch 1.9, 0005 = order idempotency in 2.3), auth, CLI, default-deny test | admin | 3.0 |
| 3.2 | Products/categories/banners CRUD, Cloudinary signing, image order, stock edit, revalidation calls | admin | 3.1 |
| 3.3 | Orders list/detail/status (calls commerce service), dashboard, settings, print slip | admin | 3.1, 2.3 |
| 3.4 | Admin UI screens (Corbel structure, VPD red) | admin | 3.2/3.3 per screen |
| 3.5 | Security review of admin: authz walk, CSRF, cookies, upload signing, revalidation tags | qa | 3.4 |

## Wave 4 — Launch (Phase 5)
| # | Task | Agent | Depends on |
|---|---|---|---|
| 4.1 ∥ | Static pages (FAQ, kushtet, privatësia, rreth nesh, kontakti), 404/500 | frontend | — (texts from the user) |
| 4.2 ∥ | Sitemap, robots, Product JSON-LD component, metadata audit | qa | 2.2 |
| 4.3 ∥ | Production Dockerfile, DEPLOY.md (Vercel + Railway/Render + Neon, EU region), backups; uvicorn with `--no-proxy-headers` and no `FORWARDED_ALLOW_IPS` (W2-I4) | qa | Wave 3 |
| 4.4 | Final integration run: compose up, seed, order end-to-end, admin edit → page revalidates | orchestrator | all |

## What can run in parallel
- 1.5 (frontend client) ∥ 1.1–1.4 (backend): the contract is the meeting point.
- 2.1/2.2 (frontend) ∥ 2.3/2.4 (commerce): different trees (`web/` vs `api/` commerce files).
- 4.1 ∥ 4.2 ∥ 4.3.
- QA reviews run after each wave, read-only, no worktree needed.

## What must be sequential
- Every migration (1.1 → 1.6 → 3.1): one Alembic chain, one agent at a time.
- 2.5 after 2.3 (needs the real endpoints and error codes).
- Admin after commerce's transition service (3.3 after 2.3).
- `main.py` / `models/__init__.py` edits: one line each, merged by the orchestrator.

## Decisions (approved by the user 2026-12-17)
- **D1** No Next.js middleware. FastAPI checks auth and roles on every admin endpoint.
- **D2** Category page 1 is ISR; filtering, sorting and pagination are browser requests to FastAPI.
- **D3** Hero banners from the DB. Promo blocks, brands and featured-category tiles stay in
  `web/lib/` as typed records, shaped so they can move to admin management later.
- **D4** Product gets `short_description` (nullable text) and `features` (JSONB array of strings).
- **D5** Honeypot returns a fake success; never creates an order, touches stock or sends email.
