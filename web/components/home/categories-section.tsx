import { ArrowRight, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import {
  featuredCategories,
  wideCategory,
  type FeaturedCategory,
} from "@/lib/featured-categories";

import { SectionHeading } from "./section-heading";

const TILE =
  "group/cat relative isolate block overflow-hidden rounded-xl bg-ink text-white shadow-[0_24px_50px_-30px_rgba(20,20,20,.5)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
const ZOOM =
  "-z-10 object-cover transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] group-hover/cat:scale-[1.06]";

function TallTile({
  category,
  priority,
}: {
  category: FeaturedCategory;
  priority: boolean;
}) {
  return (
    <Link
      href={`/kategoria/${category.slug}`}
      className={`${TILE} aspect-[4/5]`}
    >
      <Image
        src={category.imageUrl}
        alt=""
        fill
        priority={priority}
        sizes="(min-width: 1024px) 22vw, 45vw"
        unoptimized /* pre-sized file; no Vercel image optimisation */
        className={ZOOM}
      />
      <span className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,transparent_45%,rgba(0,0,0,.72))]" />
      <span className="absolute top-3 right-3 grid size-10 place-items-center rounded-full bg-white/90 text-ink backdrop-blur transition-[background-color,color,rotate] duration-300 group-hover/cat:rotate-45 group-hover/cat:bg-brand group-hover/cat:text-white sm:top-4 sm:right-4">
        <ArrowUpRight className="size-5" aria-hidden />
      </span>
      <span className="absolute inset-x-0 bottom-0 grid gap-1 p-4 sm:p-6">
        <span className="text-[clamp(18px,1.9vw,28px)] leading-tight font-bold tracking-[-0.02em]">
          {category.label}
        </span>
        <span className="hidden text-[14px] text-white/75 sm:block">
          {category.tagline}
        </span>
      </span>
    </Link>
  );
}

/**
 * Featured tiles (decision D3, `web/lib/featured-categories.ts`). `activeSlugs` are the categories
 * the API serves (`GET /categories`, shared with the header): a tile whose category was deactivated
 * is hidden instead of linking to a 404.
 */
export function CategoriesSection({
  activeSlugs,
}: {
  activeSlugs: ReadonlySet<string>;
}) {
  const tiles = featuredCategories
    .filter((c) => activeSlugs.has(c.slug))
    .slice(0, 4);
  const wide = activeSlugs.has(wideCategory.slug) ? wideCategory : null;
  if (tiles.length === 0 && !wide) return null;

  return (
    <section
      aria-labelledby="kategorite-title"
      className="mt-10 px-3 sm:mt-14 sm:px-[5%]"
    >
      <SectionHeading
        id="kategorite-title"
        title="Kategoritë më të kërkuara"
        href="/kategoria"
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-5">
        {tiles.map((c, i) => (
          <TallTile key={c.id} category={c} priority={i < 2} />
        ))}

        {wide && (
          <Link
            href={`/kategoria/${wide.slug}`}
            className={`${TILE} col-span-2 flex min-h-[200px] items-center bg-[radial-gradient(90%_140%_at_0%_0%,#ff4a4f_0%,transparent_55%),linear-gradient(135deg,var(--color-brand),var(--color-brand-deep))] lg:col-span-4 lg:min-h-[260px]`}
          >
            {/* The photo fades into the red background, so the two halves read as one card. */}
            <span className="absolute inset-y-0 right-0 -z-10 w-[62%] overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_45%)] max-sm:w-[50%]">
              <Image
                src={wide.imageUrl}
                alt=""
                fill
                sizes="(min-width: 1024px) 52vw, 50vw"
                unoptimized
                className={ZOOM}
              />
            </span>
            <span className="grid max-w-[56%] gap-2 px-5 py-6 sm:gap-3 sm:px-8 lg:max-w-[44%] lg:px-12">
              <span className="text-[11.5px] font-semibold tracking-[0.08em] text-white/80 uppercase">
                Kategoria e javës
              </span>
              <span className="text-[clamp(24px,3.2vw,48px)] leading-none font-bold tracking-[-0.035em]">
                {wide.label}
              </span>
              <span className="hidden max-w-[40ch] text-[15px] leading-relaxed text-white/80 sm:block">
                {wide.tagline}
              </span>
              <span className="mt-2 inline-flex h-10 w-fit items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-brand transition-[gap] duration-300 group-hover/cat:gap-3 sm:h-12 sm:px-6 sm:text-[14px]">
                Shiko kategorinë
                <ArrowRight className="size-4" aria-hidden />
              </span>
            </span>
          </Link>
        )}
      </div>
    </section>
  );
}
