// Brands shown on the homepage strip. Nexser and MDHL are confirmed VPD brands; the rest are
// PLACEHOLDERS to be replaced with the brands VPD really stocks. Decision D3: typed records in code
// for now, shaped like a future admin-managed table row (stable `id`).
export type Brand = {
  /** Stable record id (future admin row id). */
  id: string;
  name: string;
  slug: string;
  /** Logo file in /public/brands (SVG or transparent PNG). Until it exists, the name is shown as text. */
  logo?: string;
};

export const brands: Brand[] = [
  { id: "brand-nexser", name: "Nexser", slug: "nexser" },
  { id: "brand-mdhl", name: "MDHL", slug: "mdhl" },
  { id: "brand-tefal", name: "Tefal", slug: "tefal" },
  { id: "brand-philips", name: "Philips", slug: "philips" },
  { id: "brand-bosch", name: "Bosch", slug: "bosch" },
  { id: "brand-tescoma", name: "Tescoma", slug: "tescoma" },
  { id: "brand-sencor", name: "Sencor", slug: "sencor" },
  { id: "brand-gorenje", name: "Gorenje", slug: "gorenje" },
];
