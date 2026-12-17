"use client";

import { ChevronDown, ChevronUp, ImageOff } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";

import { cn } from "@/lib/utils";

/**
 * Vertical thumbnails on large screens (horizontal row on small), main image beside them.
 * `alts` holds the API's alt text per image (same order); a product without photos shows the same
 * neutral placeholder as the product card.
 */
export function ProductGallery({
  images,
  alts,
  name,
  badge,
}: {
  images: string[];
  alts: string[];
  name: string;
  badge?: string | null;
}) {
  const [active, setActive] = useState(0);
  const thumbs = useRef<HTMLDivElement>(null);

  const scrollThumbs = (dir: -1 | 1) => {
    const el = thumbs.current;
    if (!el) return;
    const vertical = el.scrollHeight > el.clientHeight;
    el.scrollBy(
      vertical
        ? { top: dir * el.clientHeight * 0.8, behavior: "smooth" }
        : { left: dir * el.clientWidth * 0.8, behavior: "smooth" },
    );
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,148px)_minmax(0,1fr)] lg:gap-4">
      <div className="order-2 flex flex-col gap-2 lg:order-1">
        <div
          ref={thumbs}
          className="flex gap-3 overflow-auto [scrollbar-width:none] lg:max-h-[min(70vh,720px)] lg:flex-col [&::-webkit-scrollbar]:hidden"
        >
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`Shiko foton ${i + 1} nga ${images.length}`}
              aria-current={i === active ? "true" : undefined}
              className={cn(
                "relative aspect-[4/5] w-20 shrink-0 skeleton cursor-pointer overflow-hidden rounded-lg transition-[box-shadow,opacity] sm:w-24 lg:w-full",
                i === active
                  ? "shadow-[inset_0_0_0_2px_var(--color-brand)]"
                  : "opacity-70 hover:opacity-100",
              )}
            >
              <Image
                src={src}
                alt=""
                fill
                sizes="148px"
                className="-z-0 object-cover"
              />
              {i === active && (
                <span className="absolute inset-0 rounded-lg shadow-[inset_0_0_0_2px_var(--color-brand)]" />
              )}
            </button>
          ))}
        </div>
        {images.length > 4 && (
          <div className="hidden justify-center gap-6 lg:flex">
            <button
              type="button"
              aria-label="Fotot e mëparshme"
              onClick={() => scrollThumbs(-1)}
              className="grid size-8 cursor-pointer place-items-center rounded-full hover:bg-black/5"
            >
              <ChevronUp className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Fotot e tjera"
              onClick={() => scrollThumbs(1)}
              className="grid size-8 cursor-pointer place-items-center rounded-full hover:bg-black/5"
            >
              <ChevronDown className="size-5" aria-hidden />
            </button>
          </div>
        )}
      </div>

      <div className="skeleton relative order-1 aspect-[4/5] overflow-hidden rounded-xl lg:order-2">
        {images.length === 0 && (
          <span
            role="img"
            aria-label={name}
            className="grid size-full place-items-center bg-[radial-gradient(70%_70%_at_50%_45%,#fff,#f2f2f2)]"
          >
            <ImageOff
              className="size-[30%] text-black/[.12]"
              strokeWidth={1.1}
              aria-hidden
            />
          </span>
        )}
        {images.map((src, i) => (
          <Image
            key={src}
            src={src}
            alt={alts[i] ?? name}
            fill
            priority={i === 0}
            sizes="(min-width: 1024px) 40vw, 100vw"
            className={cn(
              "object-cover transition-opacity duration-300",
              i === active ? "opacity-100" : "opacity-0",
            )}
          />
        ))}
        {badge && (
          <span className="absolute top-4 right-0 rounded-l-md bg-brand px-3 py-1.5 text-[14px] leading-none font-bold text-white tabular-nums">
            {badge}
          </span>
        )}
      </div>
    </div>
  );
}
