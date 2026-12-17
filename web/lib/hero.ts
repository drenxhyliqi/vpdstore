/**
 * Homepage hero slides, built from the API's `Banner` (`GET /home`) by `mapBanner` in
 * `web/lib/api/mappers.ts`. Photo slides carry a desktop photo and an optional mobile crop
 * (Cloudinary in production, local `/hero/...` files in the dev seed); `hero-slide.tsx` serves both
 * through the global image loader with `<picture>` art direction. Optional text renders only when set.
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

export type HeroSlide = BannerSlide;
