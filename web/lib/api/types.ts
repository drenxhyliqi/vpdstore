/**
 * Wire types for the FastAPI backend, exactly as `docs/api-contract.md` v1.6 defines them
 * (snake_case, money in integer cents, ISO 8601 UTC times). This is the only file where wire shapes
 * live: components never import from here, they use the camelCase types produced by `./mappers`.
 * When the contract changes, change this file first and let the type checker find the mappers.
 */

// ---------------------------------------------------------------------------------------------
// Shared

/** Every list endpoint: `{ items, total, page, page_size }`; `page_size` is at most 48. */
export type ApiPaginated<T> = {
  items: T[];
  total: number;
  page: number;
  page_size: number;
};

export type ApiErrorCode =
  | "not_found"
  | "out_of_stock"
  | "price_changed"
  | "rate_limited"
  | "invalid_status_transition"
  | "unauthorized"
  | "forbidden"
  | "method_not_allowed"
  | "idempotency_conflict"
  | "bad_request"
  | "internal_error";

/**
 * `extra` per code (contract v1.6 error table). Present only for the codes that define it:
 * `product_ids` for `out_of_stock` / `price_changed`, `from` / `to` for `invalid_status_transition`.
 */
export type ApiErrorExtra = {
  product_ids?: number[];
  from?: string;
  to?: string;
};

/**
 * Error body for every non-2xx response except 422 validation. `detail` is Albanian and safe to
 * show the customer; `code` is always present.
 */
export type ApiError = { detail: string; code: ApiErrorCode; extra?: ApiErrorExtra };

/** FastAPI's default 422 body (kept as-is by the API). */
export type ApiValidationError = {
  detail: { loc: (string | number)[]; msg: string; type: string }[];
};

// ---------------------------------------------------------------------------------------------
// Catalogue

export type ApiProductCard = {
  id: number;
  slug: string;
  name: string;
  price_cents: number;
  /** `null` unless the sale window is active now (the API decides). */
  sale_price_cents: number | null;
  in_stock: boolean;
  image_url: string | null;
  image_url_2: string | null;
};

export type ApiCategoryRef = { slug: string; name: string };

export type ApiProductImage = { url: string; alt: string | null };

export type ApiProductDetail = ApiProductCard & {
  sku: string;
  category: ApiCategoryRef;
  /** Root first, ending with the product's own category. */
  breadcrumbs: ApiCategoryRef[];
  brand: string | null;
  stock_qty: number;
  /** Plain text, at most 300 chars; `null` means the page omits it (decision D4). */
  short_description: string | null;
  /** Markdown. */
  description: string;
  /** Never `null`; `[]` when empty (decision D4). */
  features: string[];
  images: ApiProductImage[];
  sale_ends_at: string | null;
  related: ApiProductCard[];
};

export type ApiCategoryIcon =
  | "kitchen"
  | "home"
  | "garden"
  | "decor"
  | "care"
  | "appliances";

export type ApiCategory = {
  id: number;
  slug: string;
  name: string;
  image_url: string | null;
  icon: ApiCategoryIcon | null;
  /** One-line hint for the categories menu. */
  blurb: string | null;
  children: ApiCategory[];
};

export type ApiProductSort =
  | "newest"
  | "price_asc"
  | "price_desc"
  | "best_selling"
  | "discount"
  /** For `/kerko`: search ranking with `q`; the same as `newest` without it. */
  | "relevance";

export type ApiProductSlug = { slug: string; updated_at: string };

export type ApiBannerLayout = "image" | "scene" | "promo";
export type ApiBannerTone = "red" | "ink" | "light";

export type ApiBanner = {
  id: number;
  layout: ApiBannerLayout;
  eyebrow: string | null;
  /** Required; for `image` banners it is the photo's alt text. */
  title: string;
  subtitle: string | null;
  /** Desktop photo. Required for `image`/`scene`, `null` for `promo`. */
  image_url: string | null;
  image_url_mobile: string | null;
  /** CSS object-position, e.g. "72% 50%". */
  image_focus: string | null;
  /** Only for `promo`. */
  tone: ApiBannerTone | null;
  link_url: string | null;
  button_text: string | null;
};

export type ApiHome = {
  banners: ApiBanner[];
  sale: ApiProductCard[];
  newest: ApiProductCard[];
  best_selling: ApiProductCard[];
  top_categories: ApiCategory[];
};

export type ApiSearchSuggest = {
  products: ApiProductCard[];
  categories: ApiCategoryRef[];
};

export type ApiPublicSettings = {
  phone: string;
  email: string | null;
  address: string;
  delivery_fee_cents: number;
  free_delivery_threshold_cents: number;
  delivery_cities: string[];
  delivery_time_text: string | null;
  announcement: string | null;
  socials: {
    facebook: string | null;
    instagram: string | null;
    tiktok: string | null;
  };
};

// ---------------------------------------------------------------------------------------------
// Commerce

export type ApiCartLineInput = { product_id: number; quantity: number };

/** At most 50 lines; quantity 1–10. */
export type ApiCartQuoteRequest = { items: ApiCartLineInput[] };

export type ApiCartQuoteIssue =
  | "unavailable"
  | "insufficient_stock"
  | "price_changed";

export type ApiCartQuoteLine = {
  product_id: number;
  slug: string;
  name: string;
  image_url: string | null;
  unit_price_cents: number;
  regular_price_cents: number;
  quantity: number;
  available_qty: number;
  line_total_cents: number;
  issue: ApiCartQuoteIssue | null;
};

export type ApiCartQuoteResponse = {
  lines: ApiCartQuoteLine[];
  subtotal_cents: number;
  delivery_fee_cents: number;
  total_cents: number;
  free_delivery_threshold_cents: number;
};

/**
 * FROZEN: the body `placeOrder` in `web/lib/checkout.ts` sends to `POST /orders`, always with an
 * `Idempotency-Key: <UUID v4>` header (one key per order attempt, reused for the same body).
 */
export type ApiOrderRequest = {
  full_name: string;
  /** Digits only (a leading "+" is kept by checkout's normaliser). */
  phone: string;
  email: string | null;
  city: string;
  address: string;
  note: string | null;
  /** Honeypot, must be empty. */
  website: string;
  items: ApiCartLineInput[];
};

export type ApiOrderCreated = { order_number: string; total_cents: number };
