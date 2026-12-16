"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { mainNav } from "@/lib/site";
import { cn } from "@/lib/utils";

type Box = { left: number; width: number };

/** Corbel-style pill tabs: one soft pill glides to the hovered tab and settles back on the current one. */
export function NavTabs() {
  const pathname = usePathname();
  const active = mainNav.findIndex(
    (l) => !l.href.includes("?") && l.href === pathname,
  );
  const [hovered, setHovered] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [animate, setAnimate] = useState(false);
  const refs = useRef<(HTMLAnchorElement | null)[]>([]);
  const target = hovered ?? (active >= 0 ? active : null);

  const measure = useCallback(() => {
    const el = target === null ? null : refs.current[target];
    setBox(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
  }, [target]);

  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    const first = refs.current[0]?.parentElement?.parentElement;
    if (first) ro.observe(first);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <nav aria-label="Menuja kryesore" onPointerLeave={() => setHovered(null)}>
      <ul className="relative flex items-center gap-0.5">
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-y-0 rounded-full bg-black/[.055]",
            animate &&
              "transition-[left,width,opacity] duration-500 ease-[cubic-bezier(.16,1,.3,1)]",
          )}
          style={{
            left: box?.left ?? 0,
            width: box?.width ?? 0,
            opacity: box ? 1 : 0,
          }}
        />
        {mainNav.map((link, i) => {
          const current = i === active;
          return (
            <li key={link.href}>
              <Link
                ref={(el) => {
                  refs.current[i] = el;
                }}
                href={link.href}
                aria-current={current ? "page" : undefined}
                onPointerEnter={() => {
                  setAnimate(true);
                  setHovered(i);
                }}
                onFocus={() => {
                  setAnimate(true);
                  setHovered(i);
                }}
                onBlur={() => setHovered(null)}
                className={cn(
                  "relative flex h-10 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold tracking-[0.06em] uppercase transition-colors outline-none focus-visible:outline-2 focus-visible:outline-ink",
                  current || hovered === i ? "text-ink" : "text-neutral-500",
                )}
              >
                {link.label}
                {link.badge && (
                  <span className="grid size-[18px] place-items-center rounded-full bg-brand text-[10px] font-bold text-white">
                    {link.badge}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
