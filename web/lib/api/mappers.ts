/**
 * Pure functions from API wire shapes (`./types`, snake_case) to the camelCase types the components
 * already use. No fetching, no side effects, safe on the server and in the browser.
 * Every image URL from the API goes through `safeImageUrl`: anything but a site-relative path or an
 * allowed Cloudinary upload becomes `null`, so components show their own placeholder.
 */
import type { CartItem, CartQuote, CartQuoteLine } from "@/lib/cart-store";
import type { BannerSlide } from "@/lib/hero";
import type {
  ProductCardData,
  ProductDetail,
  ProductPage,
  SearchSuggestions,
} from "@/lib/products";
import { safeImageUrl } from "@/lib/image-url";
import { site, type CategoryIcon, type NavCategory, type StoreInfo } from "@/lib/site";

import type {
  ApiBanner,
  ApiCartQuoteLine,
  ApiCartQuoteRequest,
  ApiCartQuoteResponse,
  ApiCategory,
  ApiCategoryRef,
  ApiHome,
  ApiPaginated,
  ApiProductCard,
  ApiProductDetail,
  ApiProductSlug,
  ApiPublicSettings,
  ApiSearchSuggest,
} from "./types";

// ---------------------------------------------------------------------------------------------
// Products

export function mapProductCard(p: ApiProductCard): ProductCardData {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    priceCents: p.price_cents,
    salePriceCents: p.sale_price_cents,
    inStock: p.in_stock,
    imageUrl: safeImageUrl(p.image_url),
    imageUrl2: safeImageUrl(p.image_url_2),
  };
}

export const mapProductCards = (items: ApiProductCard[]): ProductCardData[] =>
  items.map(mapProductCard);

const mapCategoryRef = (c: ApiCategoryRef) => ({ slug: c.slug, label: c.name });

/**
 * `images` is the gallery in display order, without URLs that fail `safeImageUrl`. When no gallery
 * photo is left but the card has a main photo, the gallery is that one photo, so `images[0]` matches
 * the card. A product with no photo at all gets `images: []` (the page shows its placeholder).
 * Missing alt text falls back to the name.
 */
export function mapProductDetail(p: ApiProductDetail): ProductDetail {
  const safeGallery = p.images.flatMap((i) => {
    const url = safeImageUrl(i.url);
    return url ? [{ url, alt: i.alt }] : [];
  });
  const mainImage = safeImageUrl(p.image_url);
  const gallery =
    safeGallery.length > 0
      ? safeGallery
      : mainImage
        ? [{ url: mainImage, alt: null }]
        : [];
  return {
    ...mapProductCard(p),
    sku: p.sku,
    categorySlug: p.category.slug,
    categoryName: p.category.name,
    breadcrumbs: p.breadcrumbs.map(mapCategoryRef),
    brand: p.brand,
    stock: p.stock_qty,
    shortDescription: p.short_description?.trim() || undefined,
    description: p.description,
    features: p.features,
    images: gallery.map((i) => i.url),
    imageAlts: gallery.map((i) => i.alt?.trim() || p.name),
    saleEndsAt: p.sale_ends_at,
    related: mapProductCards(p.related),
  };
}

export function mapProductPage(page: ApiPaginated<ApiProductCard>): ProductPage {
  return {
    items: mapProductCards(page.items),
    total: page.total,
    page: page.page,
    pageSize: page.page_size,
  };
}

export const mapProductSlugs = (slugs: ApiProductSlug[]) =>
  slugs.map((s) => ({ slug: s.slug, updatedAt: s.updated_at }));

export function mapSearchSuggest(s: ApiSearchSuggest): SearchSuggestions {
  return {
    products: mapProductCards(s.products),
    categories: s.categories.map(mapCategoryRef),
  };
}

// ---------------------------------------------------------------------------------------------
// Categories

const CATEGORY_ICONS: readonly CategoryIcon[] = [
  "kitchen",
  "home",
  "garden",
  "decor",
  "care",
  "appliances",
];

/**
 * `NavCategory.icon` is required by the menus (`CategoryIcon` renders it). A category with no icon,
 * or one this build doesn't know, gets this neutral default instead of breaking the menu.
 */
export const DEFAULT_CATEGORY_ICON: CategoryIcon = "home";

const toCategoryIcon = (icon: string | null): CategoryIcon =>
  CATEGORY_ICONS.find((i) => i === icon) ?? DEFAULT_CATEGORY_ICON;

export function mapCategory(c: ApiCategory): NavCategory {
  return {
    label: c.name,
    slug: c.slug,
    icon: toCategoryIcon(c.icon),
    blurb: c.blurb,
    imageUrl: safeImageUrl(c.image_url),
    children: c.children.map(mapCategory),
  };
}

export const mapCategories = (tree: ApiCategory[]): NavCategory[] =>
  tree.map(mapCategory);

// ---------------------------------------------------------------------------------------------
// Home and banners

/** Centred crop when the admin gave no focus point. */
const DEFAULT_FOCUS = "50% 50%";

const ctaOf = (b: ApiBanner) =>
  b.link_url && b.button_text?.trim()
    ? { label: b.button_text.trim(), href: b.link_url }
    : null;

/**
 * Banner → hero slide (`BannerSlide` in `web/lib/hero.ts`, rendered by `hero-slide.tsx`). Returns null for a banner
 * this build can't show (photo layout without an allowed photo URL, unknown layout), so one bad row
 * never breaks the hero; `mapBanners` drops those.
 */
export function mapBanner(b: ApiBanner): BannerSlide | null {
  const id = `banner-${b.id}`;
  const desktop = safeImageUrl(b.image_url);
  const mobile = safeImageUrl(b.image_url_mobile);
  switch (b.layout) {
    case "image":
      if (!desktop) return null;
      return {
        kind: "image",
        id,
        image: { desktop, mobile },
        alt: b.title,
        href: b.link_url,
      };
    case "scene":
      if (!desktop) return null;
      return {
        kind: "scene",
        id,
        image: { desktop, mobile },
        focus: b.image_focus?.trim() || DEFAULT_FOCUS,
        eyebrow: b.eyebrow,
        title: b.title,
        text: b.subtitle,
        cta: ctaOf(b),
      };
    case "promo":
      return {
        kind: "promo",
        id,
        tone: b.tone ?? "red",
        eyebrow: b.eyebrow,
        title: b.title,
        text: b.subtitle,
        cta: ctaOf(b),
      };
    default:
      return null;
  }
}

export const mapBanners = (banners: ApiBanner[]): BannerSlide[] =>
  banners.map(mapBanner).filter((s): s is BannerSlide => s !== null);

export type HomeData = {
  slides: BannerSlide[];
  sale: ProductCardData[];
  newest: ProductCardData[];
  bestSelling: ProductCardData[];
  topCategories: NavCategory[];
};

export function mapHome(h: ApiHome): HomeData {
  return {
    slides: mapBanners(h.banners),
    sale: mapProductCards(h.sale),
    newest: mapProductCards(h.newest),
    bestSelling: mapProductCards(h.best_selling),
    topCategories: mapCategories(h.top_categories),
  };
}

// ---------------------------------------------------------------------------------------------
// Settings

/** The store name is not an admin setting; it stays the static brand name. */
export function mapPublicSettings(s: ApiPublicSettings): StoreInfo {
  return {
    name: site.name,
    phone: s.phone,
    email: s.email,
    address: s.address,
    deliveryFeeCents: s.delivery_fee_cents,
    freeDeliveryThresholdCents: s.free_delivery_threshold_cents,
    deliveryCities: s.delivery_cities,
    deliveryTimeText: s.delivery_time_text,
    announcement: s.announcement,
    socials: {
      facebook: s.socials.facebook,
      instagram: s.socials.instagram,
      tiktok: s.socials.tiktok,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Cart quote

/** Only ids and quantities go to the server; it prices everything itself. */
export function toQuoteRequest(
  items: Pick<CartItem, "productId" | "qty">[],
): ApiCartQuoteRequest {
  return {
    items: items.map((i) => ({ product_id: i.productId, quantity: i.qty })),
  };
}

function mapQuoteLine(l: ApiCartQuoteLine): CartQuoteLine {
  return {
    productId: l.product_id,
    slug: l.slug,
    name: l.name,
    image: safeImageUrl(l.image_url),
    unitPriceCents: l.unit_price_cents,
    regularPriceCents: l.regular_price_cents,
    qty: l.quantity,
    availableQty: l.available_qty,
    lineTotalCents: l.line_total_cents,
    issue: l.issue,
  };
}

export function mapCartQuote(q: ApiCartQuoteResponse): CartQuote {
  return {
    lines: q.lines.map(mapQuoteLine),
    subtotalCents: q.subtotal_cents,
    deliveryFeeCents: q.delivery_fee_cents,
    totalCents: q.total_cents,
    freeDeliveryThresholdCents: q.free_delivery_threshold_cents,
  };
}
