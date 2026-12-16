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
- `cd api && pytest`
- `cd api && python -m app.cli create-admin`
- `cd web && npm run dev | lint | typecheck | build`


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