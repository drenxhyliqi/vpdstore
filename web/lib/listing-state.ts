import type { ApiProductSort } from "@/lib/api/types";
import { QUERY_LIMITS } from "@/lib/api/query";
import { centsToUrlEuros, parseEuroInput } from "@/lib/format";

/**
 * Filter, sort and page state of a client product listing (category, offers, search), and its
 * round trip through the page URL: `?sort=&on_sale=1&in_stock=1&min=&max=&page=`.
 * `min`/`max` are euros in the URL ("12.5"), integer cents in state and on the wire.
 * Defaults are left out of the URL, so the clean path is the static page 1.
 */
export type ListingFilters = {
  sort: ApiProductSort;
  onSale: boolean;
  inStock: boolean;
  minCents: number | null;
  maxCents: number | null;
  page: number;
};

/** URL keys owned by the listing; anything else in the query string (e.g. `q`) is left alone. */
export const LISTING_URL_KEYS = ["sort", "on_sale", "in_stock", "min", "max", "page"] as const;

export const defaultFilters = (sort: ApiProductSort): ListingFilters => ({
  sort,
  onSale: false,
  inStock: false,
  minCents: null,
  maxCents: null,
  page: 1,
});

const flag = (v: string | null) => v === "1" || v === "true";

function price(v: string | null): number | null {
  if (v === null) return null;
  const cents = parseEuroInput(v);
  return cents === null ? null : Math.min(cents, QUERY_LIMITS.maxPriceCents);
}

/** Reads the listing state from URL params; unknown or invalid values fall back to the defaults. */
export function readFilters(
  params: URLSearchParams,
  defaultSort: ApiProductSort,
  sorts: readonly ApiProductSort[],
): ListingFilters {
  const sort = params.get("sort");
  const page = Number(params.get("page"));
  return {
    sort: sorts.find((s) => s === sort) ?? defaultSort,
    onSale: flag(params.get("on_sale")),
    inStock: flag(params.get("in_stock")),
    minCents: price(params.get("min")),
    maxCents: price(params.get("max")),
    page:
      Number.isSafeInteger(page) && page > 1
        ? Math.min(page, QUERY_LIMITS.maxPage)
        : 1,
  };
}

/** True when the state is the server-rendered default (page 1, default sort, no filters). */
export const isDefaultFilters = (f: ListingFilters, defaultSort: ApiProductSort) =>
  f.sort === defaultSort &&
  !f.onSale &&
  !f.inStock &&
  f.minCents === null &&
  f.maxCents === null &&
  f.page === 1;

/** Number of active filters (not sort or page), for the mobile "Filtrat" badge. */
export const activeFilterCount = (f: ListingFilters) =>
  Number(f.onSale) + Number(f.inStock) + Number(f.minCents !== null || f.maxCents !== null);

/**
 * Writes the state into the current URL with `history.replaceState`: no navigation, no server
 * request, no new history entry. Next.js keeps its router state in sync with native history calls.
 */
export function writeFiltersToUrl(
  f: ListingFilters,
  defaultSort: ApiProductSort,
  /** Keep `sort` even when it is the default (`/kerko` without `q` needs it to stay a listing). */
  alwaysWriteSort = false,
): void {
  const params = new URLSearchParams(window.location.search);
  for (const k of LISTING_URL_KEYS) params.delete(k);
  if (alwaysWriteSort || f.sort !== defaultSort) params.set("sort", f.sort);
  if (f.onSale) params.set("on_sale", "1");
  if (f.inStock) params.set("in_stock", "1");
  if (f.minCents !== null) params.set("min", centsToUrlEuros(f.minCents));
  if (f.maxCents !== null) params.set("max", centsToUrlEuros(f.maxCents));
  if (f.page > 1) params.set("page", String(f.page));
  const qs = params.toString();
  const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
  if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(null, "", url);
  }
}
