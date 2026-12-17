import Link from "next/link";

import { cn } from "@/lib/utils";

export type CategoryChip = { label: string; href: string; current?: boolean };

/** Subcategory links under a category title; scrolls sideways on phones instead of wrapping. */
export function CategoryChips({ chips }: { chips: CategoryChip[] }) {
  return (
    <nav aria-label="Nënkategoritë" className="-mx-3 mt-4 sm:mx-0">
      <ul className="flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:px-0">
        {chips.map((c) => (
          <li key={c.href} className="shrink-0">
            <Link
              href={c.href}
              aria-current={c.current ? "page" : undefined}
              className={cn(
                "inline-flex h-10 items-center rounded-full px-4 text-[13.5px] font-semibold transition-colors",
                c.current
                  ? "bg-ink text-white"
                  : "bg-white text-ink shadow-[inset_0_0_0_1px_rgba(26,26,26,.08)] hover:bg-black/5",
              )}
            >
              {c.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
