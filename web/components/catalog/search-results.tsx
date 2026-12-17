"use client";

import { Search } from "lucide-react";
import { useSearchParams } from "next/navigation";

import { normalizeSearchText, QUERY_LIMITS, SEARCH_DEFAULT_SORT } from "@/lib/api/query";
import type { ApiProductSort } from "@/lib/api/types";
import { SUGGEST_MIN_CHARS } from "@/lib/api/browser";
import { LISTING_URL_KEYS } from "@/lib/listing-state";

import { ProductListing } from "./product-listing";

const SEARCH_SORTS: readonly ApiProductSort[] = [
  "relevance",
  "newest",
  "price_asc",
  "price_desc",
  "best_selling",
  "discount",
];
/** Without `q` the page lists the whole catalogue ("Të rejat", "Më të shiturat" in the menu). */
const BROWSE_SORTS: readonly ApiProductSort[] = SEARCH_SORTS.filter((s) => s !== "relevance");

const BROWSE_TITLES: Partial<Record<ApiProductSort, string>> = {
  newest: "Të rejat",
  best_selling: "Më të shiturat",
  discount: "Zbritjet më të mëdha",
};

const CARD =
  "rounded-xl bg-white shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)]";

function Message({ title, text }: { title: string; text: string }) {
  return (
    <div className={`${CARD} mt-6 grid justify-items-center gap-3 px-6 py-14 text-center`}>
      <span className="grid size-16 place-items-center rounded-full bg-surface">
        <Search className="size-7 text-neutral-400" aria-hidden />
      </span>
      <h2 className="text-[18px] font-bold text-ink">{title}</h2>
      <p className="max-w-[42ch] text-[15px] text-neutral-500">{text}</p>
    </div>
  );
}

const H1 =
  "mt-5 text-[clamp(26px,2.8vw,42px)] leading-[1.08] font-bold tracking-[-0.03em] text-ink text-balance";

/**
 * `/kerko` results, fully in the browser: the route is a static shell and this component reads `q`
 * from the URL (inside the page's Suspense boundary, so the route stays static) and lists
 * `GET /products?q=…&sort=relevance` straight from FastAPI. A new search from the header changes
 * `q` and remounts the listing (`key`).
 */
export function SearchResults() {
  const params = useSearchParams();
  const q = normalizeSearchText(params.get("q")).slice(0, QUERY_LIMITS.q).trim();
  const browsing = !q && LISTING_URL_KEYS.some((k) => params.has(k));

  if (q.length > 0 && q.length < SUGGEST_MIN_CHARS) {
    return (
      <>
        <h1 className={H1}>Kërkimi</h1>
        <Message
          title="Shkruani të paktën 2 shkronja"
          text="Kërkimi fillon me dy ose më shumë shkronja, p.sh. “çajnik” ose “blender”."
        />
      </>
    );
  }

  if (!q && !browsing) {
    return (
      <>
        <h1 className={H1}>Kërkimi</h1>
        <Message
          title="Çfarë po kërkoni?"
          text="Shkruani emrin e produktit ose të kategorisë në fushën e kërkimit lart."
        />
      </>
    );
  }

  if (!q) {
    const sort = params.get("sort");
    const title =
      BROWSE_TITLES[BROWSE_SORTS.find((s) => s === sort) ?? "newest"] ?? "Të gjitha produktet";
    return (
      <>
        <h1 className={H1}>{title}</h1>
        <ProductListing
          key="browse"
          fixed={{}}
          initial={null}
          defaultSort="newest"
          sorts={BROWSE_SORTS}
          alwaysWriteSort
        />
      </>
    );
  }

  return (
    <>
      <h1 className={H1}>
        Rezultatet për <span className="text-brand">“{q}”</span>
      </h1>
      <ProductListing
        key={`q:${q}`}
        fixed={{ q }}
        initial={null}
        defaultSort={SEARCH_DEFAULT_SORT}
        sorts={SEARCH_SORTS}
        emptyTitle={`Nuk u gjet asnjë produkt për “${q}”`}
      />
    </>
  );
}
