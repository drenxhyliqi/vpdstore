"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { HeroSlide as Slide } from "@/lib/hero";
import { cn } from "@/lib/utils";

import { HeroSlide } from "./hero-slide";

const AUTOPLAY_MS = 6000;

/** Swipe/scroll-snap hero slider with dot navigation. All work happens in the browser. */
export function HeroCarousel({ slides }: { slides: Slide[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const total = slides.length;

  const goTo = useCallback(
    (i: number) => {
      const el = track.current;
      if (!el) return;
      const next = (i + total) % total;
      el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    },
    [total],
  );

  // Keep the dots in step with however the user scrolls (swipe, trackpad, arrows, dots).
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setActive(Math.round(el.scrollLeft / el.clientWidth)),
      );
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Gentle autoplay: stops while hovered or focused, when the tab is hidden, or if the user prefers less motion.
  useEffect(() => {
    if (
      total < 2 ||
      paused ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const id = window.setInterval(() => {
      if (!document.hidden) goTo(active + 1);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(id);
  }, [active, paused, goTo, total]);

  // No active banner: the homepage simply starts with the next section.
  if (total === 0) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Ofertat kryesore"
      className="px-3 sm:px-[5%]"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="group relative overflow-hidden rounded-xl bg-white shadow-[0_18px_40px_-28px_rgba(20,20,20,.35)]">
        <div
          ref={track}
          className="flex aspect-[40/21] snap-x md:aspect-[80/21] snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain touch-pan-x touch-pan-y select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {slides.map((slide, i) => (
            <HeroSlide key={slide.id} slide={slide} index={i} total={total} />
          ))}
        </div>

        {(["prev", "next"] as const).map((dir) => (
          <button
            key={dir}
            type="button"
            aria-label={
              dir === "prev" ? "Banneri i mëparshëm" : "Banneri tjetër"
            }
            onClick={() => goTo(active + (dir === "prev" ? -1 : 1))}
            className={cn(
              "absolute top-1/2 hidden size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-white/85 text-ink opacity-0 shadow-[0_8px_24px_-10px_rgba(0,0,0,.4)] backdrop-blur transition-[opacity,background-color] duration-300 group-hover:opacity-100 hover:bg-white focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ink sm:grid",
              dir === "prev" ? "left-4" : "right-4",
            )}
          >
            {dir === "prev" ? (
              <ChevronLeft className="size-5" aria-hidden />
            ) : (
              <ChevronRight className="size-5" aria-hidden />
            )}
          </button>
        ))}
      </div>

      <div
        className="mt-3 flex justify-center gap-1.5"
        role="group"
        aria-label="Zgjidh bannerin"
      >
        {slides.map((slide, i) => (
          <button
            key={slide.id}
            type="button"
            aria-label={`Shko te banneri ${i + 1}`}
            aria-current={i === active ? "true" : undefined}
            onClick={() => goTo(i)}
            className="grid h-6 cursor-pointer place-items-center px-0.5 outline-none focus-visible:[&>span]:outline-2 focus-visible:[&>span]:outline-offset-2 focus-visible:[&>span]:outline-ink"
          >
            <span
              className={cn(
                "block h-2 rounded-full transition-all duration-500 ease-[cubic-bezier(.16,1,.3,1)]",
                i === active
                  ? "w-7 bg-brand"
                  : "w-2 bg-black/20 hover:bg-black/35",
              )}
            />
          </button>
        ))}
      </div>
    </section>
  );
}
