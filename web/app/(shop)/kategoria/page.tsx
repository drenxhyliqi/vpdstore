import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CategoryIcon } from "@/components/layout/category-icon";
import { Breadcrumbs } from "@/components/product/breadcrumbs";
import { getCategories } from "@/lib/api/server";
import { categoryHref } from "@/lib/category-path";

export const metadata: Metadata = {
  title: "Të gjitha kategoritë",
  description:
    "Të gjitha kategoritë e VPD Store: kuzhina, shtëpia, dekorime dhe më shumë, me pagesë në dorëzim.",
  alternates: { canonical: "/kategoria" },
};

/**
 * Static (ISR) list of every active category, the target of "Të gjitha kategoritë" in the header
 * menu and the homepage. Uses the shop layout's cached `getCategories()` (tag `categories`).
 */
export default async function CategoriesIndexPage() {
  const categories = await getCategories();

  return (
    <main className="pb-24">
      <div className="px-3 pt-2 sm:px-[5%]">
        <Breadcrumbs items={[{ label: "Kryefaqja", href: "/" }, { label: "Kategoritë" }]} />
        <h1 className="mt-5 text-[clamp(26px,2.8vw,42px)] leading-[1.08] font-bold tracking-[-0.03em] text-ink">
          Të gjitha kategoritë
        </h1>

        <ul className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 lg:gap-5">
          {categories.map((c) => (
            <li
              key={c.slug}
              className="group/cat relative grid content-start gap-3 rounded-xl bg-white p-5 shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)] transition-shadow hover:shadow-[0_26px_50px_-26px_rgba(20,20,20,.42),inset_0_0_0_1px_rgba(26,26,26,.08)]"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand/[.08]">
                  <CategoryIcon name={c.icon} className="size-5 text-brand" strokeWidth={1.75} />
                </span>
                <div className="grid min-w-0 flex-1 gap-0.5 pt-0.5">
                  <h2 className="text-[17px] font-bold text-ink">
                    <Link
                      href={categoryHref([c.slug])}
                      className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ink"
                    >
                      {c.label}
                    </Link>
                  </h2>
                  {c.blurb && <p className="text-[14px] text-neutral-500">{c.blurb}</p>}
                </div>
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-ink transition-[background-color,color,rotate] duration-300 group-hover/cat:rotate-45 group-hover/cat:bg-brand group-hover/cat:text-white">
                  <ArrowUpRight className="size-4" aria-hidden />
                </span>
              </div>
              {c.children.length > 0 && (
                <ul className="relative z-[1] flex flex-wrap gap-1.5">
                  {c.children.map((child) => (
                    <li key={child.slug}>
                      <Link
                        href={categoryHref([c.slug, child.slug])}
                        className="inline-flex h-8 items-center rounded-full bg-surface px-3 text-[13px] font-semibold text-ink transition-colors hover:bg-black/[.08]"
                      >
                        {child.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
