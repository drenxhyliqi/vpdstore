/** Store info and delivery settings as the UI uses them; `mapPublicSettings` builds it from the API. */
export type StoreInfo = {
  name: string;
  phone: string;
  email: string | null;
  address: string;
  deliveryFeeCents: number;
  freeDeliveryThresholdCents: number;
  /** Cities the checkout accepts (the API validates against the same list). */
  deliveryCities: string[];
  deliveryTimeText: string | null;
  announcement: string | null;
  socials: {
    facebook: string | null;
    instagram: string | null;
    tiktok: string | null;
  };
};

// Static store info until Phase 1 serves it from GET /settings/public (`getPublicSettings` in
// `web/lib/api/server.ts`).
export const site = {
  name: "VPD Store",
  // TODO: replace with the real store phone.
  phone: "+383 00 000 000",
  address: "Dragobil, Malishevë",
  // TODO: placeholders until VPD confirms them; served by GET /settings/public in Phase 1.
  deliveryFeeCents: 200,
  freeDeliveryThresholdCents: 5000,
} as const;

export type FooterGroup = { title: string; links: NavLink[] };

// FAQ and legal pages are planned as static MDX pages (PLAN.md §6, Phase 5).
export const footerGroups: FooterGroup[] = [
  {
    title: "Blerja",
    links: [
      { label: "Zbritje", href: "/ofertat" },
      { label: "Të rejat", href: "/kerko?sort=newest" },
      { label: "Më të shiturat", href: "/kerko?sort=best_selling" },
      { label: "Lista e dëshirave", href: "#lista-e-deshirave" },
      { label: "Shporta", href: "/shporta" },
    ],
  },
  {
    title: "Ndihmë",
    links: [
      { label: "Si të porosisni", href: "/faq/porosite" },
      { label: "Pagesat", href: "/faq/pagesat" },
      { label: "Dërgesa", href: "/faq/dergesa" },
      { label: "Kthimet", href: "/faq/kthimet" },
      { label: "Garancia", href: "/faq/garancia" },
    ],
  },
  {
    title: "VPD Store",
    links: [
      { label: "Rreth nesh", href: "/rreth-nesh" },
      { label: "Kontakti", href: "/kontakti" },
      { label: "Kushtet e përdorimit", href: "/kushtet" },
      { label: "Privatësia", href: "/privatesia" },
    ],
  },
];

export type NavLink = { label: string; href: string; badge?: string };

export const mainNav: NavLink[] = [
  { label: "Kryefaqja", href: "/" },
  { label: "Zbritje", href: "/ofertat", badge: "%" },
  { label: "Të rejat", href: "/kerko?sort=newest" },
  { label: "Më të shiturat", href: "/kerko?sort=best_selling" },
  { label: "Kontakti", href: "/kontakti" },
];

export type CategoryIcon =
  "kitchen" | "home" | "garden" | "decor" | "care" | "appliances";
export type NavCategory = {
  label: string;
  slug: string;
  icon: CategoryIcon;
  /** One-line hint shown in the categories menu; the API may send none. */
  blurb: string | null;
  // Filled by the API mapper; the static list below leaves them out.
  imageUrl?: string | null;
  children?: NavCategory[];
};

// PLACEHOLDER: replaced by GET /categories in Phase 2. Edit to match the real catalogue.
export const navCategories: NavCategory[] = [
  {
    label: "Kuzhina",
    slug: "kuzhina",
    icon: "kitchen",
    blurb: "Enë, vegla dhe pajisje gatimi",
  },
  {
    label: "Shtëpia",
    slug: "shtepia",
    icon: "home",
    blurb: "Rehati për çdo dhomë",
  },
  {
    label: "Kopshti",
    slug: "kopshti",
    icon: "garden",
    blurb: "Vegla dhe ndriçim",
  },
  {
    label: "Dekorime",
    slug: "dekorime",
    icon: "decor",
    blurb: "Pasqyra, vazo dhe detaje",
  },
  {
    label: "Kujdes personal",
    slug: "kujdes-personal",
    icon: "care",
    blurb: "Masazh, bukuri dhe higjienë",
  },
  {
    label: "Elektroshtëpiake",
    slug: "elektroshtepiake",
    icon: "appliances",
    blurb: "Pajisje të vogla për shtëpinë",
  },
];
