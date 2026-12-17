import "server-only";

import { cache } from "react";

import type { NavCategory, StoreInfo } from "@/lib/site";
import type { ProductDetail, ProductPage } from "@/lib/products";

import { ApiRequestError, errorFromResponse, errorFromThrown } from "./errors";
import {
  mapCategories,
  mapHome,
  mapProductDetail,
  mapProductPage,
  mapProductSlugs,
  mapPublicSettings,
  type HomeData,
} from "./mappers";
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_SORT,
  OFFERS_DEFAULT_SORT,
  toProductSearchParams,
} from "./query";
import type {
  ApiCategory,
  ApiHome,
  ApiPaginated,
  ApiProductCard,
  ApiProductDetail,
  ApiProductSlug,
  ApiPublicSettings,
} from "./types";

/**
 * Server-side fetchers for the static/ISR catalogue pages (Vercel Hobby budget, CLAUDE.md).
 *
 * - Every call goes through Next's Data Cache: `revalidate: 3600` is only a safety net; freshness
 *   comes from `revalidateTag` in `web/app/api/revalidate/route.ts`, called by the API after admin
 *   writes. Tags are listed per function; each one names every kind of data the response contains,
 *   so any admin write that changes it marks it stale.
 * - Each function is wrapped in React `cache()`, so the layout and the page (and generateMetadata)
 *   share one call per render.
 * - Nothing here reads cookies, headers or search params, and nothing uses `no-store`: importing
 *   this module never makes a page dynamic.
 * - Errors throw `ApiRequestError`. During ISR a throw keeps the last good page online; at build
 *   time it fails the build, which is better than shipping empty pages.
 * - `import "server-only"` (aliased by Next, no extra package) makes a client import a build error.
 */

const REVALIDATE_SECONDS = 3600;
const TIMEOUT_MS = 10_000;

function apiBase(): string {
  const base = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL;
  if (!base) {
    throw new Error(
      "API URL missing: set API_INTERNAL_URL or NEXT_PUBLIC_API_URL for server-side fetches.",
    );
  }
  return base.replace(/\/+$/, "");
}

/**
 * GET a JSON resource through the Data Cache. Returns null on 404 when `allowNotFound` is set.
 * The 10 s timeout applies to the first fetch; Next drops the signal for background revalidation.
 */
async function getJson<T>(
  path: string,
  tags: string[],
  allowNotFound: true,
): Promise<T | null>;
async function getJson<T>(path: string, tags: string[]): Promise<T>;
async function getJson<T>(
  path: string,
  tags: string[],
  allowNotFound = false,
): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: REVALIDATE_SECONDS, tags },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw errorFromThrown(err, path);
  }
  if (res.status === 404 && allowNotFound) return null;
  if (!res.ok) throw await errorFromResponse(res, path);
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiRequestError(res.status, null, "invalid_json", `API sent invalid JSON on ${path}`);
  }
}

/** Category tree for the header menus. Tag: `categories`. */
export const getCategories = cache(async (): Promise<NavCategory[]> => {
  const tree = await getJson<ApiCategory[]>("/categories", ["categories"]);
  return mapCategories(tree);
});

/** Home page data: banners, product rows and top categories. */
export const getHome = cache(async (): Promise<HomeData> => {
  const home = await getJson<ApiHome>("/home", ["home", "products", "categories"]);
  return mapHome(home);
});

/** Store contact and delivery settings. Tag: `settings`. */
export const getPublicSettings = cache(async (): Promise<StoreInfo> => {
  const settings = await getJson<ApiPublicSettings>("/settings/public", ["settings"]);
  return mapPublicSettings(settings);
});

/**
 * One product, or null when the API says 404 (the page then calls `notFound()`). Tagged with the
 * product's own tag plus `products` (its related list shows other products) and `categories`
 * (its breadcrumbs show category names).
 */
export const getProduct = cache(async (slug: string): Promise<ProductDetail | null> => {
  const product = await getJson<ApiProductDetail>(
    `/products/${encodeURIComponent(slug)}`,
    [`product:${slug}`, "products", "categories"],
    true,
  );
  return product ? mapProductDetail(product) : null;
});

/** Every active product slug, for `generateStaticParams` (and later the sitemap). Tag: `products`. */
export const getProductSlugs = cache(async (): Promise<{ slug: string; updatedAt: string }[]> => {
  const slugs = await getJson<ApiProductSlug[]>("/products/slugs", ["products"]);
  return mapProductSlugs(slugs);
});

/**
 * Page 1 of a category with the default sort and page size: the only listing rendered on the
 * server (decision D2). Filters, sorting and later pages are browser fetches (`listProducts` in
 * `./browser`) with the same defaults from `./query`. Returns null on 404. Also tagged
 * `categories`: deactivating or moving a subcategory changes its ancestors' listings.
 */
export const getCategoryFirstPage = cache(async (slug: string): Promise<ProductPage | null> => {
  const qs = toProductSearchParams({
    category: slug,
    sort: DEFAULT_SORT,
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const page = await getJson<ApiPaginated<ApiProductCard>>(
    `/products?${qs}`,
    [`category:${slug}`, "products", "categories"],
    true,
  );
  return page ? mapProductPage(page) : null;
});

/**
 * Page 1 of the offers page: products on sale now, biggest discount first, default page size.
 * Later pages and other sorts are browser fetches. Tags `products` (prices, sale windows) and
 * `categories` (hiding a category hides its products).
 */
export const getOffersFirstPage = cache(async (): Promise<ProductPage> => {
  const qs = toProductSearchParams({
    onSale: true,
    sort: OFFERS_DEFAULT_SORT,
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  const page = await getJson<ApiPaginated<ApiProductCard>>(`/products?${qs}`, [
    "products",
    "categories",
  ]);
  return mapProductPage(page);
});
