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
];

/**
 * Page 1 of a category is pre-rendered with these values and the client sends them explicitly too,
 * so the static HTML and later client pages always agree, whatever the API's own defaults are.
 */
export const DEFAULT_SORT: ApiProductSort = "newest";
export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 48;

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
 * filter that is "off" never reaches the API. `sort`, `page` and `page_size` are always sent.
 */
export function toProductSearchParams(query: ProductQuery): URLSearchParams {
  const p = new URLSearchParams();
  const text = (key: string, v: string | undefined) => {
    const t = v?.trim();
    if (t) p.set(key, t);
  };
  const int = (key: string, v: number | undefined) => {
    if (v !== undefined && Number.isSafeInteger(v) && v >= 0) p.set(key, String(v));
  };
  text("category", query.category);
  text("q", query.q);
  if (query.onSale) p.set("on_sale", "true");
  if (query.inStock) p.set("in_stock", "true");
  text("brand", query.brand);
  int("min_price", query.minPriceCents);
  int("max_price", query.maxPriceCents);
  p.set("sort", query.sort ?? DEFAULT_SORT);
  p.set("page", String(Math.max(1, Math.floor(query.page ?? 1))));
  p.set(
    "page_size",
    String(Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(query.pageSize ?? DEFAULT_PAGE_SIZE)))),
  );
  return p;
}

/** Reads a `ProductQuery` back from URL params (wire names); unknown or invalid values are dropped. */
export function fromProductSearchParams(params: URLSearchParams): ProductQuery {
  const query: ProductQuery = {};
  const category = params.get("category")?.trim();
  if (category) query.category = category;
  const q = params.get("q")?.trim();
  if (q) query.q = q;
  if (params.get("on_sale") === "true") query.onSale = true;
  if (params.get("in_stock") === "true") query.inStock = true;
  const brand = params.get("brand")?.trim();
  if (brand) query.brand = brand;
  const min = nonNegativeInt(params.get("min_price"));
  if (min !== undefined) query.minPriceCents = min;
  const max = nonNegativeInt(params.get("max_price"));
  if (max !== undefined) query.maxPriceCents = max;
  const sort = params.get("sort");
  if (isSort(sort)) query.sort = sort;
  const page = positiveInt(params.get("page"));
  if (page !== undefined) query.page = page;
  const pageSize = positiveInt(params.get("page_size"));
  if (pageSize !== undefined) query.pageSize = Math.min(MAX_PAGE_SIZE, pageSize);
  return query;
}
