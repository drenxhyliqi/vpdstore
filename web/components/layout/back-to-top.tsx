"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

/** Round button that appears after scrolling down about one screen and scrolls smoothly back up. */
export function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setVisible(window.scrollY > window.innerHeight),
      );
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const toTop = () => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      onClick={toTop}
      aria-label="Kthehu në fillim të faqes"
      tabIndex={visible ? 0 : -1}
      className={cn(
        "fixed right-3 bottom-3 z-30 grid size-12 cursor-pointer place-items-center rounded-full bg-ink text-white shadow-[0_12px_30px_-12px_rgba(0,0,0,.5)] transition-[opacity,translate,background-color] duration-300 ease-[cubic-bezier(.16,1,.3,1)] hover:bg-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:right-4 sm:bottom-6",
        visible
          ? "translate-y-0 opacity-100"
          : "pointer-events-none translate-y-4 opacity-0",
      )}
    >
      <ArrowUp className="size-5" aria-hidden />
    </button>
  );
}
