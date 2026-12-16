// Homepage hero slides. Static for now; in Phase 4 they come from the admin "Banerat" (Banner model).
export type HeroSlide =
  | {
      kind: "image";
      id: string;
      /** Pre-sized WebP files live at `${base}-${width}.webp` for each width (no on-demand optimisation). */
      base: string;
      widths: number[];
      alt: string;
    }
  | {
      /** Background photo with the headline and button laid over its calm left side. */
      kind: "scene";
      id: string;
      base: string;
      widths: number[];
      /** CSS object-position, keeps the subject in view when the frame is cropped (e.g. on phones). */
      focus: string;
      eyebrow: string;
      title: string;
      text: string;
      cta: { label: string; href: string };
    }
  | {
      kind: "promo";
      id: string;
      tone: "red" | "ink" | "light";
      eyebrow: string;
      title: string;
      text: string;
      cta: { label: string; href: string };
    };

const SCENE_WIDTHS = [960, 1493];

export const heroSlides: HeroSlide[] = [
  {
    kind: "scene",
    id: "kuzhina",
    base: "/hero/scene-kuzhina",
    widths: SCENE_WIDTHS,
    focus: "72% 50%",
    eyebrow: "Kuzhina",
    title: "Gjithçka për kuzhinën tuaj.",
    text: "Pajisje dhe vegla që e bëjnë gatimin më të lehtë, çdo ditë.",
    cta: { label: "Shiko kuzhinën", href: "/kategoria/kuzhina" },
  },
  {
    kind: "scene",
    id: "shtepia",
    base: "/hero/scene-shtepia",
    widths: SCENE_WIDTHS,
    focus: "80% 50%",
    eyebrow: "Shtëpia",
    title: "Komoditet për çdo dhomë.",
    text: "Aksesorë që e bëjnë shtëpinë tuaj më të ngrohtë dhe më të bukur.",
    cta: { label: "Shiko produktet", href: "/kategoria/shtepia" },
  },
  {
    kind: "scene",
    id: "dekorime",
    base: "/hero/scene-dekorime",
    widths: SCENE_WIDTHS,
    focus: "75% 50%",
    eyebrow: "Dekorime",
    title: "Detaje që bëjnë diferencën.",
    text: "Pasqyra, vazo dhe aksesorë dekorativë për çdo stil.",
    cta: { label: "Shiko dekorimet", href: "/kategoria/dekorime" },
  },
  {
    kind: "scene",
    id: "kujdes-personal",
    base: "/hero/scene-kujdes-personal",
    widths: SCENE_WIDTHS,
    focus: "85% 50%",
    eyebrow: "Pagesë në dorëzim",
    title: "Pak relaks, çdo ditë.",
    text: "Porositni online dhe paguani kur t’ju arrijë porosia.",
    cta: {
      label: "Shiko kujdesin personal",
      href: "/kategoria/kujdes-personal",
    },
  },
];
