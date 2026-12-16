// Wide promo banners on the homepage. Static for now; in Phase 4 they come from the admin "Banerat".
export type PromoBanner = {
  id: string;
  eyebrow: string;
  title: string;
  text: string;
  cta: { label: string; href: string };
  /** Pre-sized local or Cloudinary image; null uses the designed placeholder for `tone`. */
  imageUrl: string | null;
  /** CSS object-position so the product stays in frame when the photo is cropped. */
  focus?: string;
  /** ink = white text over a dark shade; light = dark text over a light wash. */
  tone: "ink" | "light";
  icon: "waves" | "sofa";
};

export const homePromos: PromoBanner[] = [
  {
    id: "friteza",
    eyebrow: "Ofertë në zbritje",
    title: "Friteza me ajër",
    text: "Gatim më i shëndetshëm, me pak ose aspak vaj.",
    cta: { label: "Porosit tani", href: "/kategoria/elektroshtepiake" },
    imageUrl: "/hero/promo-friteza.webp",
    focus: "62% 60%",
    tone: "ink",
    icon: "waves",
  },
  {
    id: "espresso",
    eyebrow: "E re në VPD",
    title: "Makinë kafeje espresso",
    text: "Kafeja e preferuar si në kafene, çdo mëngjes në shtëpi.",
    cta: { label: "Porosit tani", href: "/kategoria/kuzhina" },
    imageUrl: "/hero/promo-espresso.webp",
    focus: "72% 62%",
    tone: "light",
    icon: "sofa",
  },
];
