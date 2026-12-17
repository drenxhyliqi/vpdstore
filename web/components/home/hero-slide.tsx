"use client";

import { ArrowRight } from "lucide-react";
import { getImageProps } from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { preload } from "react-dom";

import type { HeroImage, HeroSlide as Slide } from "@/lib/hero";
import { cn } from "@/lib/utils";

const TONES = {
  red: {
    box: "bg-[radial-gradient(120%_140%_at_100%_0%,#ff3b40_0%,transparent_55%),linear-gradient(135deg,var(--color-brand),var(--color-brand-deep))] text-white",
    eyebrow: "bg-white/15 text-white",
    muted: "text-white/80",
    button: "bg-white text-brand hover:bg-white/90",
    icon: "opacity-15 brightness-0 invert",
  },
  ink: {
    box: "bg-[radial-gradient(110%_130%_at_100%_0%,rgba(225,18,24,.35),transparent_60%),linear-gradient(140deg,#1a1a1a,#0d0d0d)] text-white",
    eyebrow: "bg-brand text-white",
    muted: "text-white/70",
    button: "bg-brand text-white hover:bg-brand-deep",
    icon: "opacity-90",
  },
  light: {
    box: "bg-[radial-gradient(100%_120%_at_100%_100%,rgba(225,18,24,.12),transparent_60%),linear-gradient(160deg,#ffffff,#f5f5f5)] text-ink",
    eyebrow: "bg-brand/10 text-brand",
    muted: "text-neutral-600",
    button: "bg-ink text-white hover:bg-brand",
    icon: "opacity-100",
  },
} as const;

const SIZES = "(min-width: 640px) 90vw, 100vw";
/** Below Tailwind's `sm`: phones get the mobile crop when the banner has one. */
const MOBILE_MEDIA = "(max-width: 639px)";
const DESKTOP_MEDIA = "(min-width: 640px)";

/**
 * Art-directed banner photo: a `<picture>` whose desktop `<img>` and optional mobile `<source>` both
 * get their srcset from the global loader (`web/lib/image-loader.ts`: Cloudinary resizes, local files
 * are served as-is). Same `fill` + `object-cover` box as a plain next/image. The first slide is
 * preloaded per breakpoint, so phones never download the desktop photo for the LCP.
 */
function HeroPhoto({
  image,
  alt,
  priority,
  style,
}: {
  image: HeroImage;
  alt: string;
  priority: boolean;
  style?: CSSProperties;
}) {
  const common = {
    alt,
    fill: true,
    sizes: SIZES,
    priority,
    style,
    draggable: false,
    className: "pointer-events-none object-cover",
  } as const;
  const { props: desktop } = getImageProps({ ...common, src: image.desktop });
  const mobileSrcSet = image.mobile
    ? getImageProps({ ...common, src: image.mobile }).props.srcSet
    : undefined;

  if (priority) {
    const opts = {
      as: "image",
      fetchPriority: "high",
      imageSizes: SIZES,
    } as const;
    if (mobileSrcSet) {
      preload(image.mobile!, {
        ...opts,
        imageSrcSet: mobileSrcSet,
        media: MOBILE_MEDIA,
      });
      preload(desktop.src, {
        ...opts,
        imageSrcSet: desktop.srcSet,
        media: DESKTOP_MEDIA,
      });
    } else {
      preload(desktop.src, { ...opts, imageSrcSet: desktop.srcSet });
    }
  }

  return (
    <picture>
      {mobileSrcSet && (
        <source media={MOBILE_MEDIA} srcSet={mobileSrcSet} sizes={SIZES} />
      )}
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt comes from getImageProps */}
      <img {...desktop} />
    </picture>
  );
}

export function HeroSlide({
  slide,
  index,
  total,
}: {
  slide: Slide;
  index: number;
  total: number;
}) {
  const label = `${index + 1} nga ${total}`;

  if (slide.kind === "scene") {
    return (
      <div
        role="group"
        aria-roledescription="slide"
        aria-label={label}
        className="relative flex h-full w-full shrink-0 snap-start snap-always items-center overflow-hidden text-ink"
      >
        <HeroPhoto
          image={slide.image}
          alt=""
          priority={index === 0}
          style={{ objectPosition: slide.focus }}
        />
        {/* Soft light wash on the left keeps the copy readable, strongest on small screens. */}
        <span className="absolute inset-0 bg-[linear-gradient(90deg,rgba(250,248,245,.92),rgba(250,248,245,.55)_45%,transparent_70%)] sm:bg-[linear-gradient(90deg,rgba(250,248,245,.7),transparent_55%)]" />
        <div className="relative grid max-w-[min(560px,62%)] gap-1.5 px-[6%] max-sm:max-w-[72%] sm:gap-3">
          {slide.eyebrow && (
            <span className="w-fit rounded-full bg-brand px-2.5 py-1 text-[10.5px] font-semibold tracking-[0.06em] text-white uppercase sm:px-3 sm:text-xs">
              {slide.eyebrow}
            </span>
          )}
          <h2 className="text-[clamp(20px,3.6vw,56px)] leading-[1.02] font-bold tracking-[-0.035em] text-balance">
            {slide.title}
          </h2>
          {slide.text && (
            <p className="hidden max-w-md text-[clamp(14px,1.15vw,17px)] leading-relaxed text-neutral-600 sm:block">
              {slide.text}
            </p>
          )}
          {slide.cta && (
            <Link
              href={slide.cta.href}
              tabIndex={-1}
              className="mt-1 inline-flex h-9 w-fit items-center gap-2 rounded-full bg-brand px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-brand-deep sm:mt-2 sm:h-12 sm:px-6 sm:text-[15px]"
            >
              {slide.cta.label}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (slide.kind === "image") {
    const photo = (
      <HeroPhoto image={slide.image} alt={slide.alt} priority={index === 0} />
    );
    return (
      <div
        role="group"
        aria-roledescription="slide"
        aria-label={label}
        className="relative h-full w-full shrink-0 snap-start snap-always"
      >
        {slide.href ? (
          <Link href={slide.href} tabIndex={-1} className="absolute inset-0">
            {photo}
          </Link>
        ) : (
          photo
        )}
      </div>
    );
  }

  const t = TONES[slide.tone];
  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={label}
      className={cn(
        "relative flex h-full w-full shrink-0 snap-start snap-always items-center overflow-hidden",
        t.box,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static decorative PNG, no optimisation wanted */}
      <img
        src="/logo-icon.png"
        alt=""
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-1/2 right-[4%] h-[78%] w-auto -translate-y-1/2 select-none max-sm:right-[-6%] max-sm:h-[60%] max-sm:opacity-20",
          t.icon,
        )}
      />
      <div className="relative z-[1] grid max-w-[min(620px,62%)] gap-2 px-[6%] max-sm:max-w-[78%] sm:gap-4">
        {slide.eyebrow && (
          <span
            className={cn(
              "w-fit rounded-full px-2.5 py-1 text-[10.5px] font-semibold tracking-[0.06em] uppercase sm:px-3 sm:text-xs",
              t.eyebrow,
            )}
          >
            {slide.eyebrow}
          </span>
        )}
        <h2 className="text-[clamp(20px,4.2vw,64px)] leading-[1.02] font-bold tracking-[-0.035em] text-balance">
          {slide.title}
        </h2>
        {slide.text && (
          <p
            className={cn(
              "hidden max-w-md text-[clamp(14px,1.25vw,18px)] leading-relaxed sm:block",
              t.muted,
            )}
          >
            {slide.text}
          </p>
        )}
        {slide.cta && (
          <Link
            href={slide.cta.href}
            tabIndex={-1}
            className={cn(
              "mt-1 inline-flex h-9 w-fit items-center gap-2 rounded-full px-4 text-[12.5px] font-semibold transition-colors sm:mt-2 sm:h-12 sm:px-6 sm:text-[15px]",
              t.button,
            )}
          >
            {slide.cta.label}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
    </div>
  );
}
