// "Kategoritë më të kërkuara" tiles. DEMO images (from VPD's own product photos) to preview the layout;
// in Phase 4 the admin picks the categories and uploads their images.
export type FeaturedCategory = {
  label: string;
  slug: string;
  tagline: string;
  imageUrl: string;
};

/** Four tall tiles. */
export const featuredCategories: FeaturedCategory[] = [
  {
    label: "Kuzhina",
    slug: "kuzhina",
    tagline: "Vegla, thika dhe pajisje",
    imageUrl: "/demo-categories/kuzhina.webp",
  },
  {
    label: "Shtëpia",
    slug: "shtepia",
    tagline: "Komoditet për çdo dhomë",
    imageUrl: "/demo-categories/shtepia.webp",
  },
  {
    label: "Dekorime",
    slug: "dekorime",
    tagline: "Detaje që bëjnë diferencën",
    imageUrl: "/demo-categories/dekorime.webp",
  },
  {
    label: "Kujdes personal",
    slug: "kujdes-personal",
    tagline: "Relaks dhe kujdes çdo ditë",
    imageUrl: "/demo-categories/kujdes-personal.webp",
  },
];

/** One wide, shorter tile under the four. */
export const wideCategory: FeaturedCategory = {
  label: "Elektroshtëpiake",
  slug: "elektroshtepiake",
  tagline: "Furra, blendera, kana dhe dispenzerë uji me çmime të mira.",
  imageUrl: "/demo-categories/elektroshtepiake.webp",
};
