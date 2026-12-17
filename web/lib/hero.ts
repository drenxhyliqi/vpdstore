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

/**
 * Hero slides built from the API's `Banner` (GET /home), see `mapBanner` in `web/lib/api/mappers.ts`.
 *
 * The static slides above name pre-sized local files (`${base}-${width}.webp`) and pick one with a
 * per-slide loader. API banners instead carry two explicit URLs: a desktop photo (`image_url`) and an
 * optional mobile crop (`image_url_mobile`), Cloudinary in production, local `/hero/...` paths in the
 * dev seed. Plan for task 2.1 (minimal component change):
 *   1. Change `heroSlides` consumers to take `BannerSlide[]` from `getHome()`, then make `HeroSlide`
 *      an alias of `BannerSlide` and delete the static array plus `base`/`widths`.
 *   2. In `hero-slide.tsx`, drop the per-slide `loader` and the `${base}-${w}` src. Render the photo
 *      with `getImageProps` art direction: a `<picture>` with `<source media="(max-width: 639px)">`
 *      for `image.mobile` and the desktop `<img>`; both go through the global loader in
 *      `web/lib/image-loader.ts` (Cloudinary resizes, local files are served as-is). Keep `sizes`,
 *      `fill`, `priority` on the first slide and `objectPosition: focus` unchanged.
 *   3. Render `eyebrow`, `text` and `cta` only when not null; `image` slides wrap in a link when
 *      `href` is set. The layout, classes and tones stay as they are.
 */
export type HeroImage = { desktop: string; mobile: string | null };

export type BannerSlide =
  | {
      kind: "image";
      id: string;
      image: HeroImage;
      alt: string;
      href: string | null;
    }
  | {
      kind: "scene";
      id: string;
      image: HeroImage;
      focus: string;
      eyebrow: string | null;
      title: string;
      text: string | null;
      cta: { label: string; href: string } | null;
    }
  | {
      kind: "promo";
      id: string;
      tone: "red" | "ink" | "light";
      eyebrow: string | null;
      title: string;
      text: string | null;
      cta: { label: string; href: string } | null;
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
