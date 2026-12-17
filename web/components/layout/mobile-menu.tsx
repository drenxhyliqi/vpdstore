"use client";

import { ChevronRight, Menu, Phone } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { mainNav, type NavCategory } from "@/lib/site";
import { cn } from "@/lib/utils";

import { CategoryIcon } from "./category-icon";

const ITEM =
  "flex h-11 w-full items-center gap-3 rounded-[14px] px-3 text-[13px] font-semibold tracking-[0.06em] text-ink uppercase transition-colors hover:bg-black/5";

export function MobileMenu({
  categories,
  phone,
}: {
  categories: NavCategory[];
  phone: string;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="Hap menunë"
        className="-mr-3 grid size-11 cursor-pointer place-items-center rounded-full text-ink transition-colors active:bg-black/5 md:hidden" /* icon lines up with the logo inset; tap area stays 44px */
      >
        <Menu className="size-5" aria-hidden />
      </SheetTrigger>
      <SheetContent
        side="right"
        className="gap-0 overflow-y-auto rounded-[24px] bg-white p-2 shadow-[0_24px_60px_-18px_rgba(20,20,20,.34)] data-[side=right]:inset-y-3 data-[side=right]:right-3 data-[side=right]:h-auto data-[side=right]:w-[min(360px,calc(100vw-24px))] data-[side=right]:border-0 data-[side=right]:sm:max-w-[360px]"
      >
        <SheetTitle className="px-3 pt-2.5 pb-1 text-[15px] font-bold">
          Menuja
        </SheetTitle>
        <nav aria-label="Menuja kryesore" className="mt-1">
          <ul className="grid gap-0.5">
            {mainNav.map((link) => {
              const current =
                !link.href.includes("?") && link.href === pathname;
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={close}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      ITEM,
                      current && "bg-ink text-white hover:bg-ink",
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
        <nav aria-labelledby="mobile-categories" className="mt-2">
          <p
            id="mobile-categories"
            className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-[0.06em] text-neutral-500 uppercase"
          >
            Kategoritë
          </p>
          <ul className="grid gap-0.5">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/kategoria/${c.slug}`}
                  onClick={close}
                  className={ITEM}
                >
                  <CategoryIcon
                    name={c.icon}
                    className="size-[18px] text-neutral-500"
                  />
                  {c.label}
                  <ChevronRight
                    className="ml-auto size-4 text-neutral-400"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <a
          href={`tel:${phone.replace(/\s/g, "")}`}
          className="mt-3 flex items-center gap-3 rounded-[16px] bg-surface px-3 py-3 text-[13.5px] font-semibold text-ink"
        >
          <span className="grid size-8 place-items-center rounded-full bg-white">
            <Phone className="size-4 text-brand" aria-hidden />
          </span>
          {phone}
        </a>
      </SheetContent>
    </Sheet>
  );
}
