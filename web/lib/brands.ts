// Brands shown on the homepage strip. Nexser and MDHL are confirmed VPD brands; the rest are
// PLACEHOLDERS to be replaced with the brands VPD really stocks (and later managed in the admin).
export type Brand = {
  name: string;
  slug: string;
  /** Logo file in /public/brands (SVG or transparent PNG). Until it exists, the name is shown as text. */
  logo?: string;
};

export const brands: Brand[] = [
  { name: "Nexser", slug: "nexser" },
  { name: "MDHL", slug: "mdhl" },
  { name: "Tefal", slug: "tefal" },
  { name: "Philips", slug: "philips" },
  { name: "Bosch", slug: "bosch" },
  { name: "Tescoma", slug: "tescoma" },
  { name: "Sencor", slug: "sencor" },
  { name: "Gorenje", slug: "gorenje" },
];
