"use client";

import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { NavCategory } from "@/lib/site";

import { CategoryIcon } from "./category-icon";

/** Three lines that fold into an ✕ while the menu is open (pure CSS, follows aria-expanded). */
function MenuGlyph() {
  const line =
    "absolute left-1/2 h-[1.75px] w-3.5 -translate-x-1/2 rounded-full bg-current transition-[transform,opacity,top] duration-300 ease-[cubic-bezier(.22,1,.36,1)]";
  return (
    <span aria-hidden className="relative block size-4">
      <span
        className={`${line} top-[3.5px] group-aria-expanded/trigger:top-[7px] group-aria-expanded/trigger:rotate-45`}
      />
      <span
        className={`${line} top-[7px] group-aria-expanded/trigger:opacity-0`}
      />
      <span
        className={`${line} top-[10.5px] group-aria-expanded/trigger:top-[7px] group-aria-expanded/trigger:-rotate-45`}
      />
    </span>
  );
}

/**
 * Desktop categories: a light trigger (red icon chip + label) that opens a small mega menu:
 * category tiles with icon and hint on the left, a sale promo on the right.
 */
export function CategoriesMenu({ categories }: { categories: NavCategory[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="group/trigger inline-flex h-10 cursor-pointer items-center gap-2.5 rounded-full bg-surface py-1 pr-3.5 pl-1 text-[12.5px] font-semibold tracking-[0.06em] text-ink uppercase shadow-[inset_0_0_0_1px_rgba(26,26,26,.06)] transition-colors outline-none hover:bg-black/[.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-expanded:bg-black/[.06]">
        <span className="grid size-8 place-items-center rounded-full bg-brand text-white shadow-[0_6px_14px_-6px_rgba(225,18,24,.7)] transition-colors group-hover/trigger:bg-brand-deep group-aria-expanded/trigger:bg-brand-deep">
          <MenuGlyph />
        </span>
        Kategoritë
        <ChevronDown
          className="size-4 text-neutral-400 transition-transform duration-300 group-aria-expanded/trigger:rotate-180"
          aria-hidden
        />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="start"
        sideOffset={14}
        className="w-[min(760px,calc(100vw-48px))] p-3"
      >
        <div className="grid grid-cols-[minmax(0,1fr)_220px] gap-3">
          <DropdownMenuGroup className="grid content-start gap-1">
            <p className="px-3 pt-1 pb-2 text-[11.5px] font-semibold tracking-[0.08em] text-neutral-400 uppercase">
              Blini sipas kategorisë
            </p>
            <div className="grid grid-cols-2 gap-1">
              {categories.map((c) => (
                <DropdownMenuItem
                  key={c.slug}
                  render={<Link href={`/kategoria/${c.slug}`} />}
                  className="group/cat h-auto items-start gap-3 rounded-xl p-3 hover:bg-surface focus:bg-surface"
                >
                  <span className="grid size-6 shrink-0 place-items-center pt-0.5 [&_svg]:text-brand!">
                    <CategoryIcon
                      name={c.icon}
                      className="size-5"
                      strokeWidth={1.75}
                    />
                  </span>
                  <span className="grid min-w-0 gap-0.5 pt-0.5">
                    <span className="text-[14.5px] font-semibold text-ink">
                      {c.label}
                    </span>
                    <span className="truncate text-[12.5px] font-normal text-neutral-500">
                      {c.blurb}
                    </span>
                  </span>
                </DropdownMenuItem>
              ))}
            </div>
            <DropdownMenuItem
              render={<Link href="/kategoria" />}
              className="mt-1 h-11 justify-between rounded-xl border-t-0 px-3 text-[13.5px] text-ink hover:bg-surface focus:bg-surface"
            >
              Të gjitha kategoritë
              <ArrowRight className="size-4 text-ink!" />
            </DropdownMenuItem>
          </DropdownMenuGroup>

          <DropdownMenuItem
            render={<Link href="/ofertat" />}
            className="group/promo relative isolate h-auto min-h-[280px] flex-col items-start justify-end gap-1.5 overflow-hidden rounded-xl bg-ink p-4 text-white hover:bg-ink focus:bg-ink"
          >
            <Image
              src="/hero/sale-promo.webp"
              alt=""
              fill
              sizes="220px"
              unoptimized
              className="-z-10 object-cover object-[70%_70%] transition-transform duration-700 group-hover/promo:scale-105"
            />
            <span
              aria-hidden
              className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,transparent_30%,rgba(0,0,0,.75))]"
            />
            <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold tracking-[0.06em] uppercase">
              Ofertë
            </span>
            <span className="text-[20px] leading-tight font-bold tracking-[-0.02em]">
              Zbritje deri në −50%
            </span>
            <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-white/85">
              Shiko ofertat
              <ArrowUpRight className="size-3.5 text-white! transition-transform group-hover/promo:translate-x-0.5 group-hover/promo:-translate-y-0.5" />
            </span>
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
