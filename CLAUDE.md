# CLAUDE.md — VPD Store online shop

Read PLAN.md before any task. Work on one phase at a time and stop when that phase's goal is met.

## Stack
- `web/`: Next.js 15 App Router, TypeScript (strict), Tailwind, shadcn/ui, Zustand (cart), zod + react-hook-form (forms).
- `api/`: FastAPI, Python 3.12, SQLAlchemy 2 (typed `Mapped[]`), Alembic, Pydantic v2, PostgreSQL 16, Resend, Cloudinary.

## Rules
- Money is integer cents everywhere (`price_cents`). Format only in the UI: `9,99 €` (comma decimal, space, € after).
- The server is the source of truth for prices and stock. Never trust prices sent by the browser.
- All customer-facing text is Albanian, with correct ë and ç. Code, variables and comments are English.
- Payment is cash on delivery only. Customers never log in; only admins do.
- Secrets (Resend, Cloudinary secret, JWT) live only in `api/.env`. Nothing secret gets a `NEXT_PUBLIC_` prefix.
- Every DB schema change goes through an Alembic migration.
- Add or update tests with every backend change (`pytest`). Run `pytest` and `npm run lint && npm run typecheck` before saying a task is done.
- Keep components small; server components by default, `"use client"` only when needed.

## Brand
- Red `#E11218`, deep red `#9C070D`, white `#FFFFFF`, text `#1A1A1A`, light grey background `#F5F5F5`.
- Font: Inter. Discount badge: white text on red. Sale price red, old price grey and struck through.

## Commands
- `docker compose up` — Postgres + API (:8000) + web (:3000)
- `cd api && alembic upgrade head` / `alembic revision --autogenerate -m "..."`
- `cd api && pytest` (uses `TEST_DATABASE_URL`, default `postgresql+psycopg://vpd:vpd@localhost:55432/vpd_test`)
- `cd api && python -m app.cli create-admin`
- `cd web && npm run dev | lint | typecheck | build`

## Git
- Commit messages are plain: **no `Co-Authored-By` or other Claude attribution lines**, in commits and PR descriptions.
- Never reset, stash, checkout over or otherwise discard uncommitted changes you did not make.

## Architecture (shared by every agent)

Current state (2026-12-17): the storefront in `web/` is built on **demo data** (`web/lib/products.ts`,
`site.ts`, `hero.ts`, `promos.ts`, `brands.ts`, `featured-categories.ts`). The API in `api/` is a
Phase 0 skeleton (health route, one migration that enables `unaccent` + `pg_trgm`). The goal is to
replace demo data with API data **without changing the storefront's look**.

**API contract:** `docs/api-contract.md` is the single source of truth for every request/response
shape. Backend and frontend both follow it. Only the orchestrator edits it; agents propose changes.

### Who runs what (Vercel Hobby budget)
| Traffic | Runs on | Rule |
|---|---|---|
| Catalogue pages (`/`, `/kategoria/...`, `/produkti/...`, `/ofertat`) | Vercel, **ISR** | Server-side `fetch` with `next: { revalidate: 3600, tags: [...] }`. Freshness comes from on-demand `revalidateTag`, not short timers. No `cookies()`, `headers()`, `searchParams` or `cache: "no-store"` in these pages (each makes the page dynamic). |
| Filters, sort, pages 2+ on category pages; `/kerko`; typeahead | **Browser → FastAPI directly** | The static page renders page 1 with the default sort; further changes are client fetches to the API. Debounce typeahead (≥250 ms). Never proxy through Next route handlers. |
| Cart quote, place order | **Browser → FastAPI directly** | No Next route handlers or server actions for commerce. |
| Admin panel (`/admin`) | **Static client shell → FastAPI directly** with `credentials: "include"` | FastAPI enforces auth and roles on every admin route. **No Next.js middleware** (decision D1). The shell calls `GET /admin/auth/me` and shows the login screen on 401. |
| Cache invalidation | One Next route handler `web/app/api/revalidate/route.ts` | Called by the API (BackgroundTask) after admin writes, with `REVALIDATE_SECRET`. Revalidates tags only. |

Cache tags: `categories`, `settings`, `home`, `products`, `product:<slug>`, `category:<slug>`.
Every admin write must revalidate exactly the tags it affects.

**Two API URLs in `web/`:** `NEXT_PUBLIC_API_URL` (browser) and server-only `API_INTERNAL_URL`
(server-side fetches; in Docker this is `http://api:8000/api/v1`, because `localhost` inside the web
container is not the API). Server code falls back to `NEXT_PUBLIC_API_URL` when it is unset.

**Images:** `web/next.config.ts` sets a global `next/image` loader (`web/lib/image-loader.ts`).
Cloudinary URLs get `f_auto,q_auto,c_limit,w_<width>` so Cloudinary resizes them; local files in
`web/public` are served as-is (they are already sized WebP). Vercel's image optimizer is never used.
Product image URLs in the API are full `https://res.cloudinary.com/...` URLs. Always pass `sizes`.
Don't put `unoptimized` on Cloudinary images (it bypasses the loader and ships full-size files);
it stays only on local pre-sized assets, as today.

**Admin session across subdomains:** production runs the site on `www.<domain>` and the API on
`api.<domain>` (same registrable domain = same-site). The API sets a **host-only** cookie (no
`Domain` attribute) on its own host: `httpOnly`, `Secure` when `ENV=production`, `SameSite=Lax`,
`Path=/`. Browser fetches with `credentials: "include"` send it because the request is same-site;
Next.js never reads it. CORS allows exactly the origins in `WEB_ORIGIN` (comma-separated) with
credentials. Vercel preview URLs (`*.vercel.app`) are cross-site: admin login is **not supported
there** and previews are never added to `WEB_ORIGIN` in production.

**Promo blocks, brands, featured-category tiles** (decision D3) stay as typed data in `web/lib/`
for now. Keep each one a plain array of a typed record with ids, so it can later move to an
admin-managed table and endpoint without touching components.

**Tests need Postgres:** search uses `unaccent`/`pg_trgm` and orders use `SELECT … FOR UPDATE`, so
pytest runs against the dedicated `vpd_test` database (`TEST_DATABASE_URL`), never SQLite and never
the dev `vpd` database. Compose creates it on a fresh volume (`docker/postgres/init/`); for an
existing volume run `docker compose exec db psql -U vpd -c "CREATE DATABASE vpd_test"`.

## Multi-agent workflow

The main session is the **orchestrator** (plan and task waves: `docs/roadmap.md`). Five subagents live in `.claude/agents/`:
`backend-engineer`, `frontend-engineer`, `commerce-engineer`, `admin-engineer`, `qa-engineer`.

### File ownership
| Owner | Files |
|---|---|
| orchestrator | `CLAUDE.md`, `PLAN.md`, `docs/api-contract.md`, `.claude/**`, `docker-compose.yml`, all `.env.example` files, `api/pyproject.toml` + `uv.lock`, `web/package.json` + lock, `web/next.config.ts`, `api/app/main.py` router list |
| backend-engineer | `api/app/core/**` (config, db, errors, http), `api/app/models/{category,product,setting,banner}.py`, `api/app/models/__init__.py`, `api/alembic/**` (migration chain), `api/app/schemas/catalog*.py`, `api/app/routers/public/{categories,products,home,search,settings}.py`, `api/app/services/{catalog,search}.py`, `api/app/seed.py`, `api/tests/conftest.py`, catalogue tests |
| commerce-engineer | `api/app/models/order.py`, `api/app/schemas/{cart,order}.py`, `api/app/routers/public/{cart,orders}.py`, `api/app/services/{pricing,orders,email}.py`, `api/app/emails/**`, `api/app/core/ratelimit.py`, commerce tests |
| admin-engineer | `api/app/models/admin_user.py`, `api/app/core/security.py`, `api/app/routers/admin/**`, `api/app/schemas/admin*.py`, `api/app/services/{cloudinary,revalidate,dashboard}.py`, `api/app/cli.py`, `web/app/admin/**`, `web/components/admin/**`, `web/lib/admin-api.ts`, admin tests |
| frontend-engineer | `web/app/(shop)/**`, `web/app/api/revalidate/**`, `web/components/**` except `admin/` and `seo/`, `web/lib/**` except `admin-api.ts`, `web/public/**`, `web/app/globals.css`, `web/app/layout.tsx` |
| qa-engineer | `api/tests/security/**`, `web/components/seo/**`, `web/app/{sitemap,robots}.ts`, production `Dockerfile`s, `DEPLOY.md`, CI config, review reports in `docs/reviews/` |

Rules:
1. Read the relevant code before editing. Edit only files you own. If you need a change in a file
   someone else owns, stop and report the exact change needed to the orchestrator.
2. **Shared hotspots:** `api/app/models/__init__.py` and `api/app/main.py` take one import/`include_router`
   line per agent; add only your line and touch nothing else.
3. **Migrations are serialized:** only one agent creates a migration at a time, and only when the
   orchestrator's brief says so. Write the new revision's `down_revision` from `alembic heads` at that moment.
4. Contract first: never change a request/response shape that is not in `docs/api-contract.md`.
   Propose the change in your report.
5. No new dependency unless the orchestrator's brief names it.
6. No fake data paths in production code. Demo data is deleted once the real source exists.
7. Before reporting done, run the checks for what you touched (`cd api && pytest`,
   `cd web && npm run lint && npm run typecheck`) and paste the real result. Say plainly what
   you did not verify.
8. Every report ends with the Vercel Hobby report (section 8 below) plus: files changed, contract
   changes proposed, follow-ups for other agents.


# Vercel Hobby Plan – Resource Optimization Rules

You must prioritize minimizing Vercel resource consumption in every change you make to this project.

**Context:**
My Vercel account uses the Hobby (Free) plan, which has limited monthly resource allowances. I recently received a warning that my team had consumed 90% of its included Fluid Active CPU allowance (4 hours).

I do NOT want to upgrade to Vercel Pro just to host university projects and personal applications.

## 1. Minimize Server-Side CPU Usage

- Avoid unnecessary Server-Side Rendering (SSR).
- Prefer Static Site Generation (SSG) and pre-rendered pages wherever possible.
- Use React Server Components appropriately, but do not assume that using Server Components automatically makes a page resource-efficient.
- Avoid executing expensive calculations on every page request.
- Do not introduce unnecessary server-side logic when the same result can be achieved statically or on the client.
- Avoid unnecessary API route executions.

## 2. Caching Strategy

- Cache reusable data wherever appropriate.
- Avoid repeatedly fetching identical data on every request.
- Use Next.js caching and revalidation mechanisms correctly for the installed Next.js version.
- Prefer static data and build-time generation when the data does not change frequently.
- Avoid disabling caching without a clear technical reason.
- Ensure cache configurations do not introduce stale or incorrect data.

## 3. Database and API Efficiency

- Avoid unnecessary database queries.
- Prevent N+1 query problems.
- Do not repeatedly fetch the same data across components.
- Keep API endpoints lightweight.
- Avoid expensive processing inside serverless functions.
- Use pagination for large datasets.
- Never introduce polling or frequent automatic refreshes without a clear requirement.

## 4. Background Tasks and Automation

- Avoid unnecessary cron jobs and scheduled functions.
- Do not introduce infinite loops, excessive retries, or aggressive polling.
- Use sensible timeouts and retry limits.
- Ensure background processes cannot execute continuously or unnecessarily.

## 5. Third-Party Requests

- Avoid unnecessary external API calls.
- Reuse cached responses when appropriate.
- Do not repeatedly request external resources when the data can be reused.
- Avoid unnecessary image processing and optimization requests.

## 6. Before Implementing Any Feature

Before writing code:

1. Identify whether the feature requires server-side execution.
2. Consider whether it can be implemented statically or client-side instead.
3. Evaluate its potential impact on Fluid Active CPU, Function Invocations, Build Execution, and Data Transfer.
4. Choose the most resource-efficient architecture that still meets the functional requirements.

## 7. Existing Code and Refactoring

When modifying existing code:

- Do not unnecessarily convert static pages into dynamic pages.
- Do not introduce additional server components, API routes, middleware, or server actions without justification.
- Preserve existing caching strategies unless there is a concrete reason to change them.
- Avoid unnecessary architectural complexity.
- Do not sacrifice application functionality, security, SEO, or user experience simply to reduce resource consumption.

## 8. Mandatory Reporting

After implementing a feature, provide a short report containing:

- What changed.
- Whether server-side execution was introduced or increased.
- What caching strategy is being used.
- Potential impact on Vercel Hobby resource consumption.
- Any remaining resource-efficiency concerns.

**IMPORTANT:**

Do not blindly optimize everything or make architectural changes without understanding the project first.

Inspect the existing codebase, Next.js version, deployment configuration, and current architecture before making decisions.

Your goal is to build a fast, maintainable, production-quality application while keeping Vercel Hobby resource consumption as low as reasonably possible.

Treat these requirements as ongoing project constraints, not one-time optimization suggestions.