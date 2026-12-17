// "Kategoritë më të kërkuara" tiles. Decision D3: typed records in code for now (images from VPD's
// own product photos, pre-sized in /public); later the admin picks the categories and uploads images.
// Shaped like a future table row: stable `id`, the category `slug` it links to, display fields.
// The homepage hides a tile whose category is not active in `GET /categories`.
export type FeaturedCategory = {
  /** Stable record id (future admin row id). */
  id: string;
  label: string;
  slug: string;
  tagline: string;
  imageUrl: string;
};

/** Four tall tiles. */
export const featuredCategories: FeaturedCategory[] = [
  {
    id: "featured-kuzhina",
    label: "Kuzhina",
    slug: "kuzhina",
    tagline: "Vegla, thika dhe pajisje",
    imageUrl: "/demo-categories/kuzhina.webp",
  },
  {
    id: "featured-shtepia",
    label: "Shtëpia",
    slug: "shtepia",
    tagline: "Komoditet për çdo dhomë",
    imageUrl: "/demo-categories/shtepia.webp",
  },
  {
    id: "featured-dekorime",
    label: "Dekorime",
    slug: "dekorime",
    tagline: "Detaje që bëjnë diferencën",
    imageUrl: "/demo-categories/dekorime.webp",
  },
  {
    id: "featured-kujdes-personal",
    label: "Kujdes personal",
    slug: "kujdes-personal",
    tagline: "Relaks dhe kujdes çdo ditë",
    imageUrl: "/demo-categories/kujdes-personal.webp",
  },
];

/** One wide, shorter tile under the four. */
export const wideCategory: FeaturedCategory = {
  id: "featured-elektroshtepiake",
  label: "Elektroshtëpiake",
  slug: "elektroshtepiake",
  tagline: "Furra, blendera, kana dhe dispenzerë uji me çmime të mira.",
  imageUrl: "/demo-categories/elektroshtepiake.webp",
};
