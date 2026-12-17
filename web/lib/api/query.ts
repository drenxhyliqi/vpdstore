import type { ApiProductSort } from "./types";

/**
 * Filters for `GET /products`, in the UI's camelCase. The same object drives the static page 1
 * (server.ts) and every later client fetch (browser.ts), and can round-trip through the page URL
 * with `toProductSearchParams` / `fromProductSearchParams` (task 2.2, `history.replaceState`).
 */
export type ProductQuery = {
  category?: string;
  q?: string;
  onSale?: boolean;
  inStock?: boolean;
  brand?: string;
  /** Integer cents (sent as `min_price`). */
  minPriceCents?: number;
  /** Integer cents (sent as `max_price`). */
  maxPriceCents?: number;
  sort?: ApiProductSort;
  page?: number;
  pageSize?: number;
};

export const PRODUCT_SORTS: readonly ApiProductSort[] = [
  "newest",
  "price_asc",
  "price_desc",
  "best_selling",
  "discount",
  "relevance",
];

/**
 * Page 1 of a category is pre-rendered with these values and the client sends them explicitly too,
 * so the static HTML and later client pages always agree, whatever the API's own defaults are.
 */
export const DEFAULT_SORT: ApiProductSort = "newest";
export const DEFAULT_PAGE_SIZE = 24;
/** `/ofertat` page 1 (ISR) and its client listing: biggest discount first. */
export const OFFERS_DEFAULT_SORT: ApiProductSort = "discount";
/** `/kerko`: search ranking first (the API treats it as `newest` without `q`). */
export const SEARCH_DEFAULT_SORT: ApiProductSort = "relevance";
export const MAX_PAGE_SIZE = 48;

/**
 * Contract v1.7 input limits. Values past them would get a 422, so the client trims text to the
 * limit and clamps numbers instead. Lengths are UTF-16 units, never more than the API's characters.
 */
export const QUERY_LIMITS = {
  q: 200,
  brand: 100,
  category: 140,
  /** Integer cents (1 000 000 €). */
  maxPriceCents: 100_000_000,
  maxPage: 10_000,
} as const;

/**
 * NUL and other control characters are rejected by the API (422); they never come from typing.
 * Tab, newline, vertical tab, form feed and CR (U+0009-U+000D) are whitespace instead (below).
 */
const CONTROL_CHARS = /[\u0000-\u0008\u000e-\u001f\u007f]/g;
/** Any run of whitespace (spaces, tabs, newlines, NBSP, ...). */
const WHITESPACE_RUN = /\s+/g;

/**
 * Contract v1.7 search-text rule: control characters are stripped, every run of whitespace (tabs
 * and newlines included) becomes one space, and the ends are trimmed. Pasted multi-line text
 * therefore never reaches the API as a 422.
 */
export function normalizeSearchText(v: string | null | undefined): string {
  return (v ?? "").replace(CONTROL_CHARS, "").replace(WHITESPACE_RUN, " ").trim();
}

/** Normalised text (see `normalizeSearchText`) cut to `max`; `undefined` when nothing is left. */
function cleanText(v: string | null | undefined, max: number): string | undefined {
  const t = normalizeSearchText(v).slice(0, max).trim();
  return t ? t : undefined;
}

const clampPrice = (v: number) => Math.min(QUERY_LIMITS.maxPriceCents, v);
const clampPage = (v: number) => Math.min(QUERY_LIMITS.maxPage, Math.max(1, Math.floor(v)));

const isSort = (v: string | null): v is ApiProductSort =>
  v !== null && (PRODUCT_SORTS as readonly string[]).includes(v);

const positiveInt = (v: string | null): number | undefined => {
  if (v === null || !/^\d+$/.test(v)) return undefined;
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
};

const nonNegativeInt = (v: string | null): number | undefined => {
  if (v === null || !/^\d+$/.test(v)) return undefined;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : undefined;
};

/**
 * Query string for `GET /products` (wire names). Empty values and `false` flags are left out, so a
 * filter that is "off" never reaches the API. `sort`, `page` and `page_size` are always sent. Values
 * are kept inside `QUERY_LIMITS`, so a long pasted search or an edited URL never turns into a 422.
 */
export function toProductSearchParams(query: ProductQuery): URLSearchParams {
  const p = new URLSearchParams();
  const text = (key: keyof typeof QUERY_LIMITS, v: string | undefined) => {
    const t = cleanText(v, QUERY_LIMITS[key]);
    if (t) p.set(key, t);
  };
  const price = (key: string, v: number | undefined) => {
    if (v !== undefined && Number.isSafeInteger(v) && v >= 0) p.set(key, String(clampPrice(v)));
  };
  text("category", query.category);
  text("q", query.q);
  if (query.onSale) p.set("on_sale", "true");
  if (query.inStock) p.set("in_stock", "true");
  text("brand", query.brand);
  price("min_price", query.minPriceCents);
  price("max_price", query.maxPriceCents);
  p.set("sort", query.sort ?? DEFAULT_SORT);
  p.set("page", String(clampPage(query.page ?? 1)));
  p.set(
    "page_size",
    String(Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(query.pageSize ?? DEFAULT_PAGE_SIZE)))),
  );
  return p;
}

/** Reads a `ProductQuery` back from URL params (wire names); unknown or invalid values are dropped. */
export function fromProductSearchParams(params: URLSearchParams): ProductQuery {
  const query: ProductQuery = {};
  const category = cleanText(params.get("category"), QUERY_LIMITS.category);
  if (category) query.category = category;
  const q = cleanText(params.get("q"), QUERY_LIMITS.q);
  if (q) query.q = q;
  if (params.get("on_sale") === "true") query.onSale = true;
  if (params.get("in_stock") === "true") query.inStock = true;
  const brand = cleanText(params.get("brand"), QUERY_LIMITS.brand);
  if (brand) query.brand = brand;
  const min = nonNegativeInt(params.get("min_price"));
  if (min !== undefined) query.minPriceCents = clampPrice(min);
  const max = nonNegativeInt(params.get("max_price"));
  if (max !== undefined) query.maxPriceCents = clampPrice(max);
  const sort = params.get("sort");
  if (isSort(sort)) query.sort = sort;
  const page = positiveInt(params.get("page"));
  if (page !== undefined) query.page = clampPage(page);
  const pageSize = positiveInt(params.get("page_size"));
  if (pageSize !== undefined) query.pageSize = Math.min(MAX_PAGE_SIZE, pageSize);
  return query;
}
