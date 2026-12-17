// Product shape used by the storefront cards. Mirrors the API's product list item (PLAN.md §3).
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
  /** Second photo (API `image_url_2`), e.g. for a hover swap. Optional so demo data still fits. */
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

// DEMO DATA. The real source is the API layer in `web/lib/api/` (server.ts for ISR pages, browser.ts
// for client fetches, mappers.ts turns API JSON into the types above). Task 2.1 switches the pages
// over and deletes the demo data below; the exported types and helpers stay.
// Until then it only previews how product photos display. Real VPD products are entered in the admin
// and served by the API (Phase 1/4). Prices here are placeholders.
const img = (slug: string) => `/demo-products/${slug}.webp`;

const demoCatalog: ProductCardData[] = [
  {
    id: 1,
    slug: "blender-nexser",
    name: "Blender Nexser 1,5 L me mulli",
    priceCents: 5990,
    salePriceCents: 3990,
    inStock: true,
    imageUrl: img("blender-nexser"),
  },
  {
    id: 2,
    slug: "set-thikash-me-mbajtese",
    name: "Set thikash dhe veglash kuzhine me mbajtëse",
    priceCents: 3490,
    salePriceCents: 2490,
    inStock: true,
    imageUrl: img("set-thikash-me-mbajtese"),
  },
  {
    id: 3,
    slug: "masazhues-kembesh",
    name: "Masazhues elektrik për këmbë me ngrohje",
    priceCents: 8990,
    salePriceCents: 5490,
    inStock: true,
    imageUrl: img("masazhues-kembesh"),
  },
  {
    id: 4,
    slug: "irrigator-oral",
    name: "Irrigator oral me ujë, i rimbushshëm",
    priceCents: 3990,
    salePriceCents: 2790,
    inStock: true,
    imageUrl: img("irrigator-oral"),
  },
  {
    id: 5,
    slug: "pjate-servirjeje-druri",
    name: "Pjatë servirjeje druri me 4 tasa qeramike",
    priceCents: 2490,
    salePriceCents: null,
    inStock: true,
    imageUrl: img("pjate-servirjeje-druri"),
  },
  {
    id: 6,
    slug: "kane-elektrike-qelqi",
    name: "Kanë elektrike qelqi Nexser 1,7 L",
    priceCents: 3290,
    salePriceCents: 2290,
    inStock: true,
    imageUrl: img("kane-elektrike-qelqi"),
  },
  {
    id: 7,
    slug: "pasqyre-led-kozmetike",
    name: "Pasqyrë kozmetike me ndriçim LED",
    priceCents: 4490,
    salePriceCents: 2990,
    inStock: false,
    imageUrl: img("pasqyre-led-kozmetike"),
  },
  {
    id: 8,
    slug: "dispenzer-uji",
    name: "Dispenzer uji Nexser, i ngrohtë dhe i ftohtë",
    priceCents: 24900,
    salePriceCents: 18900,
    inStock: true,
    imageUrl: img("dispenzer-uji"),
  },
  {
    id: 9,
    slug: "mbajtese-veglash-inoks",
    name: "Mbajtëse inoksi për vegla kuzhine",
    priceCents: 1990,
    salePriceCents: null,
    inStock: true,
    imageUrl: img("mbajtese-veglash-inoks"),
  },
  {
    id: 10,
    slug: "cajnik-qelqi-me-filter",
    name: "Çajnik qelqi me filtër inoksi 1 L",
    priceCents: 1690,
    salePriceCents: null,
    inStock: true,
    imageUrl: img("cajnik-qelqi-me-filter"),
  },
  {
    id: 11,
    slug: "furre-elektrike-nexser",
    name: "Furrë elektrike Nexser 45 L me ventilim",
    priceCents: 12900,
    salePriceCents: 9490,
    inStock: true,
    imageUrl: img("furre-elektrike-nexser"),
  },
  {
    id: 12,
    slug: "fshese-dore-per-makine",
    name: "Fshesë dore pa kabllo për makinë",
    priceCents: 3990,
    salePriceCents: null,
    inStock: true,
    imageUrl: img("fshese-dore-per-makine"),
  },
];

export const demoSaleProducts = demoCatalog.filter(
  (p) => p.salePriceCents !== null,
);
export const demoNewestProducts = [...demoCatalog].reverse();

// Demo ranking for "Më të shiturat"; the API sorts by units sold (`sort=best_selling`).
const BEST_SELLING_IDS = [3, 1, 11, 8, 6, 2];
export const demoBestSellers = BEST_SELLING_IDS.map((id) =>
  demoCatalog.find((p) => p.id === id)!,
).filter(Boolean);

// ---------------------------------------------------------------------------------------------
// Product detail page. Mirrors the API's product detail (PLAN.md §3–4). DEMO DATA below.

export type ProductDetail = ProductCardData & {
  sku: string;
  categorySlug: string;
  stock: number;
  /** Plain text. Absent when the API sends `null`: the page then omits it (decision D4). */
  shortDescription?: string;
  /** Markdown from the API (plain text in the demo data). */
  description: string;
  features: string[];
  /** Gallery images, first one is the main photo. */
  images: string[];
  // Optional fields below are filled by the API mapper; the demo data leaves them out.
  /** Alt text per entry of `images` (same order). */
  imageAlts?: string[];
  categoryName?: string;
  /** Category path, root first, ending with the product's own category. */
  breadcrumbs?: { slug: string; label: string }[];
  brand?: string | null;
  /** ISO 8601 UTC end of the active sale window, or null. */
  saleEndsAt?: string | null;
  /** Related products chosen by the API. */
  related?: ProductCardData[];
};

type DetailExtra = Omit<ProductDetail, keyof ProductCardData | "images">;

const gallery = (slug: string) =>
  [1, 2, 3].map((n) => `/demo-products/${slug}-${n}.webp`);

const DETAILS: Record<string, DetailExtra> = {
  "blender-nexser": {
    sku: "VPD-1001",
    categorySlug: "kuzhina",
    stock: 24,
    shortDescription:
      "Blender 1,5 L me mulli shtesë për kafe dhe erëza. Ideal për smoothie, supa dhe salca.",
    description:
      "Blenderi Nexser bluan dhe përzien shpejt falë thikave prej inoksi dhe motorit të fuqishëm. Ena prej qelqi është e lehtë për t’u pastruar, ndërsa mulli i vogël shërben për kafe, arra dhe erëza.",
    features: [
      "Enë qelqi 1,5 L",
      "Mulli shtesë për kafe dhe erëza",
      "Thika prej inoksi",
      "Disa shpejtësi + funksion pulse",
    ],
  },
  "set-thikash-me-mbajtese": {
    sku: "VPD-1002",
    categorySlug: "kuzhina",
    stock: 8,
    shortDescription:
      "Set thikash dhe veglash kuzhine me mbajtëse dekorative, gati për përdorim çdo ditë.",
    description:
      "Seti përfshin thika për çdo nevojë dhe vegla gatimi që nuk e gërvishtin tiganin. Mbajtësja i mban të rregullta dhe i jep kuzhinës një pamje të pastër.",
    features: [
      "Thika prej inoksi",
      "Vegla gatimi që nuk gërvishtin",
      "Mbajtëse e qëndrueshme",
      "Dorezë ergonomike",
    ],
  },
  "masazhues-kembesh": {
    sku: "VPD-1003",
    categorySlug: "kujdes-personal",
    stock: 15,
    shortDescription:
      "Masazhues elektrik për këmbë me ngrohje dhe disa nivele intensiteti.",
    description:
      "Pas një dite të gjatë, masazhuesi relakson këmbët me presion të butë dhe ngrohje. Paneli me prekje ju lejon të zgjidhni programin dhe intensitetin.",
    features: [
      "Funksion ngrohjeje",
      "Disa programe masazhi",
      "Panel me prekje",
      "Mbulesë që hiqet dhe lahet",
    ],
  },
  "irrigator-oral": {
    sku: "VPD-1004",
    categorySlug: "kujdes-personal",
    stock: 3,
    shortDescription:
      "Irrigator oral i rimbushshëm për pastrim të thellë mes dhëmbëve.",
    description:
      "Rryma e ujit pastron aty ku furça nuk arrin. I lehtë, pa kabllo dhe me bateri të rimbushshme, i përshtatshëm edhe për udhëtime.",
    features: [
      "Bateri e rimbushshme",
      "Disa nivele presioni",
      "Rezervuar uji që hiqet",
      "I papërshkueshëm nga uji",
    ],
  },
  "pjate-servirjeje-druri": {
    sku: "VPD-1005",
    categorySlug: "shtepia",
    stock: 12,
    shortDescription:
      "Pjatë servirjeje prej druri me 4 tasa qeramike për meze dhe ëmbëlsira.",
    description:
      "E përsosur për mysafirë: arra, fruta, salca ose ëmbëlsira në tavolinë me një pamje elegante. Druri natyral dhe tasat qeramike lahen lehtë.",
    features: [
      "Dru natyral",
      "4 tasa qeramike",
      "Dorezë për mbajtje",
      "Ideal për servirje",
    ],
  },
  "kane-elektrike-qelqi": {
    sku: "VPD-1006",
    categorySlug: "elektroshtepiake",
    stock: 30,
    shortDescription:
      "Kanë elektrike qelqi 1,7 L me ndriçim dhe fikje automatike.",
    description:
      "Ujë i nxehtë për çaj ose kafe brenda pak minutash. Trupi prej qelqi ju lejon të shihni nivelin e ujit, ndërsa fikja automatike e bën të sigurt.",
    features: [
      "Kapacitet 1,7 L",
      "Fikje automatike",
      "Bazë rrotulluese 360°",
      "Filtër kundër gëlqeres",
    ],
  },
  "pasqyre-led-kozmetike": {
    sku: "VPD-1007",
    categorySlug: "dekorime",
    stock: 0,
    shortDescription: "Pasqyrë kozmetike me ndriçim LED dhe tri nuanca drite.",
    description:
      "Drita e njëtrajtshme LED e bën grimin dhe kujdesin e fytyrës më të lehtë. Mbështetësja e qëndrueshme e mban pasqyrën në këndin që ju duhet.",
    features: [
      "Ndriçim LED me prekje",
      "Tri nuanca drite",
      "Kënd i rregullueshëm",
      "Karikim me USB",
    ],
  },
  "dispenzer-uji": {
    sku: "VPD-1008",
    categorySlug: "elektroshtepiake",
    stock: 5,
    shortDescription:
      "Dispenzer uji Nexser me ujë të ngrohtë dhe të ftohtë, me kabinet poshtë.",
    description:
      "Ujë i freskët ose i ngrohtë në çdo moment, në shtëpi apo në zyrë. Kabineti poshtë shërben për gota, kapsula ose bombola rezervë.",
    features: [
      "Ujë i ngrohtë dhe i ftohtë",
      "Bllokim sigurie për fëmijë",
      "Kabinet ruajtjeje",
      "Panel me prekje",
    ],
  },
  "mbajtese-veglash-inoks": {
    sku: "VPD-1009",
    categorySlug: "kuzhina",
    stock: 40,
    shortDescription:
      "Mbajtëse inoksi për vegla kuzhine me tabaka që mbledh ujin.",
    description:
      "Mban veglat e kuzhinës të rregullta dhe të thata. Inoksi nuk ndryshket dhe tabakaja poshtë mbledh ujin pas larjes.",
    features: [
      "Inoks që nuk ndryshket",
      "Tabaka për ujin",
      "Ndarje për vegla",
      "Bazë kundër rrëshqitjes",
    ],
  },
  "cajnik-qelqi-me-filter": {
    sku: "VPD-1010",
    categorySlug: "kuzhina",
    stock: 18,
    shortDescription: "Çajnik qelqi 1 L me filtër inoksi për çaj gjethesh.",
    description:
      "Shikoni si hapet çaji në ujë të nxehtë. Filtri prej inoksi ndan gjethet dhe hiqet lehtë për pastrim.",
    features: [
      "Qelq rezistent ndaj nxehtësisë",
      "Filtër inoksi",
      "Kapacitet 1 L",
      "Lahet në pjatalarëse",
    ],
  },
  "furre-elektrike-nexser": {
    sku: "VPD-1011",
    categorySlug: "elektroshtepiake",
    stock: 7,
    shortDescription:
      "Furrë elektrike Nexser 45 L me ventilim, kohëmatës dhe dritë brenda.",
    description:
      "Pjekje e njëtrajtshme për pica, mish dhe ëmbëlsira falë ventilimit. Kohëmatësi dhe termostati ju lejojnë të gatuani pa e ndjekur vazhdimisht.",
    features: [
      "Kapacitet 45 L",
      "Ventilim për pjekje të njëtrajtshme",
      "Kohëmatës dhe termostat",
      "Dritë brenda furrës",
    ],
  },
  "fshese-dore-per-makine": {
    sku: "VPD-1012",
    categorySlug: "shtepia",
    stock: 11,
    shortDescription:
      "Fshesë dore pa kabllo, e fuqishme, për makinë dhe shtëpi.",
    description:
      "E lehtë dhe e vogël, pastron shpejt ulëset e makinës, divanin ose këndet e vështira. Filtri lahet dhe përdoret sërish.",
    features: [
      "Pa kabllo, e rimbushshme",
      "Thithje e fortë",
      "Filtër që lahet",
      "Aksesorë për kënde",
    ],
  },
};

export const demoProductDetails: ProductDetail[] = demoCatalog.map((p) => ({
  ...p,
  ...DETAILS[p.slug],
  inStock: DETAILS[p.slug].stock > 0,
  images: gallery(p.slug),
}));

export function getDemoProduct(slug: string): ProductDetail | undefined {
  return demoProductDetails.find((p) => p.slug === slug);
}

/** Same category first, then the rest; never the product itself. */
export function getDemoRelated(
  product: ProductDetail,
  limit = 6,
): ProductCardData[] {
  const others = demoProductDetails.filter((p) => p.id !== product.id);
  const same = others.filter((p) => p.categorySlug === product.categorySlug);
  return [
    ...same,
    ...others.filter((p) => p.categorySlug !== product.categorySlug),
  ].slice(0, limit);
}

/** Albanian stock line, as in the design ("Më shumë se 10 artikuj në stok"). */
export function stockLabel(stock: number): string {
  if (stock <= 0) return "E shitur, nuk ka në stok";
  if (stock > 10) return "Më shumë se 10 artikuj në stok";
  return stock === 1
    ? "Vetëm 1 artikull në stok"
    : `Vetëm ${stock} artikuj në stok`;
}
