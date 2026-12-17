import type { CartItem, CartQuote } from "@/lib/cart-store";
import type { ProductPage, SearchSuggestions } from "@/lib/products";

import { errorFromResponse, errorFromThrown, ApiRequestError } from "./errors";
import { mapCartQuote, mapProductPage, mapSearchSuggest, toQuoteRequest } from "./mappers";
import {
  normalizeSearchText,
  QUERY_LIMITS,
  toProductSearchParams,
  type ProductQuery,
} from "./query";
import type {
  ApiCartQuoteResponse,
  ApiPaginated,
  ApiProductCard,
  ApiSearchSuggest,
} from "./types";

/**
 * Browser → FastAPI calls (never proxied through Next, so they cost no Vercel function time).
 * Callers pass an AbortSignal and abort stale requests (typeahead, fast filter changes). There are
 * no retries and no polling here: one user action, one request. A 15 s timeout stops a hung request.
 * Public endpoints need no cookie, so `credentials` stays the default.
 */

const TIMEOUT_MS = 15_000;
/** Typeahead minimum (the input also enforces it; this keeps the API from ever seeing 1 letter). */
export const SUGGEST_MIN_CHARS = 2;

function apiBase(): string {
  // Must be written out in full so Next inlines it into the client bundle.
  const base = process.env.NEXT_PUBLIC_API_URL;
  if (!base) throw new ApiRequestError(0, null, "no_api_url", "NEXT_PUBLIC_API_URL is not set");
  return base.replace(/\/+$/, "");
}

/** The caller's signal plus the timeout; falls back to the caller's alone on old browsers. */
function withTimeout(signal?: AbortSignal): AbortSignal | undefined {
  if (typeof AbortSignal.timeout !== "function") return signal;
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  if (!signal) return timeout;
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal;
}

async function requestJson<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      ...init,
      headers: { Accept: "application/json", ...init.headers },
      signal: withTimeout(init.signal ?? undefined),
    });
  } catch (err) {
    throw errorFromThrown(err, path);
  }
  if (!res.ok) throw await errorFromResponse(res, path);
  try {
    return (await res.json()) as T;
  } catch (err) {
    // An abort can also land while the body is being read.
    if (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")) {
      throw errorFromThrown(err, path);
    }
    throw new ApiRequestError(res.status, null, "invalid_json", `API sent invalid JSON on ${path}`);
  }
}

/** Category filters, sorting, pages 2+ and `/kerko` results (`GET /products`). */
export async function listProducts(
  query: ProductQuery,
  signal?: AbortSignal,
): Promise<ProductPage> {
  const data = await requestJson<ApiPaginated<ApiProductCard>>(
    `/products?${toProductSearchParams(query)}`,
    { signal },
  );
  return mapProductPage(data);
}

/** Typeahead (`GET /search/suggest`). Below 2 characters it answers empty without a request. */
export async function suggest(q: string, signal?: AbortSignal): Promise<SearchSuggestions> {
  const term = normalizeSearchText(q).slice(0, QUERY_LIMITS.q).trim();
  if (term.length < SUGGEST_MIN_CHARS) return { products: [], categories: [] };
  const data = await requestJson<ApiSearchSuggest>(
    `/search/suggest?${new URLSearchParams({ q: term })}`,
    { signal },
  );
  return mapSearchSuggest(data);
}

/**
 * Server prices, stock and issues for the cart (`POST /cart/quote`). Call it when the cart page or
 * checkout opens, not on a timer. Never reserves stock.
 */
export async function quoteCart(
  items: Pick<CartItem, "productId" | "qty">[],
  signal?: AbortSignal,
): Promise<CartQuote> {
  const data = await requestJson<ApiCartQuoteResponse>("/cart/quote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(toQuoteRequest(items)),
    signal,
  });
  return mapCartQuote(data);
}
