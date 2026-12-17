// Product shape used by the storefront cards (API `ProductCard`, mapped by `mapProductCard`).
export type ProductCardData = {
  id: number;
  slug: string;
  name: string;
  priceCents: number;
  /** Set only while the sale window is active; the API decides that. */
  salePriceCents: number | null;
  inStock: boolean;
  /** Cloudinary URL once products exist; null shows a placeholder tile. */
  imageUrl: string | null;
  /** Second photo (API `image_url_2`), e.g. for a hover swap. */
  imageUrl2?: string | null;
};

/** One page of a product list (`GET /products`), mapped from the API's paginated shape. */
export type ProductPage = {
  items: ProductCardData[];
  total: number;
  page: number;
  pageSize: number;
};

/** Typeahead result (`GET /search/suggest`). */
export type SearchSuggestions = {
  products: ProductCardData[];
  categories: { slug: string; label: string }[];
};

/** Discount % is computed, never stored: round((price - sale) / price * 100). */
export function discountPercent(
  p: Pick<ProductCardData, "priceCents" | "salePriceCents">,
): number | null {
  if (p.salePriceCents === null || p.salePriceCents >= p.priceCents)
    return null;
  return Math.round(((p.priceCents - p.salePriceCents) / p.priceCents) * 100);
}

// ---------------------------------------------------------------------------------------------
// Product detail page (`GET /products/{slug}`, mapped by `mapProductDetail`).

export type ProductDetail = ProductCardData & {
  sku: string;
  categorySlug: string;
  stock: number;
  /** Plain text. Absent when the API sends `null`: the page then omits it (decision D4). */
  shortDescription?: string;
  /** Markdown from the API (rendered as plain text for now). */
  description: string;
  features: string[];
  /** Gallery images, first one is the main photo; empty when the product has no photo. */
  images: string[];
  /** Alt text per entry of `images` (same order). */
  imageAlts: string[];
  categoryName: string;
  /** Category path, root first, ending with the product's own category. */
  breadcrumbs: { slug: string; label: string }[];
  brand: string | null;
  /** ISO 8601 UTC end of the active sale window, or null. */
  saleEndsAt: string | null;
  /** Related products chosen by the API. */
  related: ProductCardData[];
};

/** Albanian stock line, as in the design ("Më shumë se 10 artikuj në stok"). */
export function stockLabel(stock: number): string {
  if (stock <= 0) return "E shitur, nuk ka në stok";
  if (stock > 10) return "Më shumë se 10 artikuj në stok";
  return stock === 1
    ? "Vetëm 1 artikull në stok"
    : `Vetëm ${stock} artikuj në stok`;
}
