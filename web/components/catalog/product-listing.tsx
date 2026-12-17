"use client";

import { PackageSearch, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { ProductCard } from "@/components/product/product-card";
import { ProductCardsSkeleton } from "@/components/skeletons/skeleton";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { listProducts } from "@/lib/api/browser";
import { ApiRequestError } from "@/lib/api/errors";
import { DEFAULT_PAGE_SIZE, type ProductQuery } from "@/lib/api/query";
import type { ApiProductSort } from "@/lib/api/types";
import {
  activeFilterCount,
  defaultFilters,
  isDefaultFilters,
  readFilters,
  writeFiltersToUrl,
  type ListingFilters,
} from "@/lib/listing-state";
import type { ProductPage } from "@/lib/products";

import { FiltersPanel } from "./filters-panel";
import { Pagination } from "./pagination";
import { SortMenu } from "./sort-menu";

const CARD =
  "rounded-xl bg-white shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)]";
/** Card photo widths for this grid (2 / 3 / 3 beside the sidebar / 4 columns). */
const CARD_SIZES =
  "(min-width: 1280px) 17vw, (min-width: 1024px) 22vw, (min-width: 768px) 30vw, 45vw";

const countLabel = (n: number) => (n === 1 ? "1 produkt" : `${n} produkte`);

type Status = "ready" | "loading" | "error";

/**
 * Filters, sort and pages for a product list, entirely in the browser (decision D2): every change
 * is one `GET /products` straight to FastAPI (no Next server, no Vercel function), the previous
 * request is aborted, and a response that is no longer the latest is dropped. The state lives in
 * the URL through `history.replaceState`, so the page itself stays static.
 *
 * `initial` is the server-rendered page 1 with `defaultSort` and no filters (ISR). On load the URL
 * is read once: when it asks for something else the list is fetched, otherwise `initial` is shown
 * as is, without a request. Without `initial` (search) the first state is always fetched.
 */
export function ProductListing({
  fixed,
  initial,
  defaultSort,
  sorts,
  showOnSaleFilter = true,
  alwaysWriteSort = false,
  emptyTitle = "Nuk u gjet asnjë produkt",
}: {
  /** Part of the query the page owns: `{ category }`, `{ onSale: true }` or `{ q }`. */
  fixed: Pick<ProductQuery, "category" | "onSale" | "q">;
  initial: ProductPage | null;
  defaultSort: ApiProductSort;
  sorts: readonly ApiProductSort[];
  showOnSaleFilter?: boolean;
  /** Keep `sort` in the URL even when it is the default (see `writeFiltersToUrl`). */
  alwaysWriteSort?: boolean;
  emptyTitle?: string;
}) {
  const [filters, setFilters] = useState<ListingFilters>(() => defaultFilters(defaultSort));
  const [data, setData] = useState<ProductPage | null>(initial);
  const [status, setStatus] = useState<Status>(initial ? "ready" : "loading");
  const [sheetOpen, setSheetOpen] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const latest = useRef(0);
  const topRef = useRef<HTMLDivElement>(null);
  // The page passes plain values that never change while this component is mounted.
  const fixedRef = useRef(fixed);
  const initialRef = useRef(initial);

  const load = useCallback(
    async (f: ListingFilters) => {
      controller.current?.abort();
      const id = ++latest.current;
      if (initialRef.current && isDefaultFilters(f, defaultSort)) {
        // Back to the server-rendered state: no request needed.
        controller.current = null;
        setData(initialRef.current);
        setStatus("ready");
        return;
      }
      const ctrl = new AbortController();
      controller.current = ctrl;
      setStatus("loading");
      try {
        const page = await listProducts(
          {
            ...fixedRef.current,
            onSale: fixedRef.current.onSale || f.onSale,
            inStock: f.inStock,
            minPriceCents: f.minCents ?? undefined,
            maxPriceCents: f.maxCents ?? undefined,
            sort: f.sort,
            page: f.page,
            pageSize: DEFAULT_PAGE_SIZE,
          },
          ctrl.signal,
        );
        if (id !== latest.current) return;
        setData(page);
        setStatus("ready");
      } catch (err) {
        if (id !== latest.current) return;
        if (err instanceof ApiRequestError && err.aborted) return;
        setStatus("error");
      }
    },
    [defaultSort],
  );

  // Read the URL once, before the first paint, so a filtered link never flashes page 1 for long.
  useLayoutEffect(() => {
    const f = readFilters(new URLSearchParams(window.location.search), defaultSort, sorts);
    if (!showOnSaleFilter) f.onSale = false;
    setFilters(f);
    if (!initialRef.current || !isDefaultFilters(f, defaultSort)) void load(f);
    return () => controller.current?.abort();
  }, [defaultSort, sorts, showOnSaleFilter, load]);

  const apply = (next: ListingFilters, scroll = false) => {
    setFilters(next);
    writeFiltersToUrl(next, defaultSort, alwaysWriteSort);
    void load(next);
    if (scroll) topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const patch = (p: Partial<ListingFilters>) => apply({ ...filters, ...p, page: 1 });
  const clear = () => apply({ ...defaultFilters(defaultSort), sort: filters.sort });

  const total = data?.total ?? 0;
  const pageSize = data?.pageSize || DEFAULT_PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const activeCount = activeFilterCount(filters);
  const items = data?.items ?? [];

  const panel = (className?: string, headerClassName?: string) => (
    <FiltersPanel
      filters={filters}
      showOnSale={showOnSaleFilter}
      onChange={patch}
      onClear={clear}
      canClear={activeCount > 0}
      className={className}
      headerClassName={headerClassName}
    />
  );

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:items-start lg:gap-8 xl:grid-cols-[270px_minmax(0,1fr)]">
      <aside
        aria-label="Filtrat"
        className={`${CARD} hidden py-5 lg:sticky lg:top-40 lg:block`}
      >
        {panel("px-2")}
      </aside>

      <div ref={topRef} className="min-w-0 scroll-mt-44">
        {/* Phones: Filtrat + sort share the first row, the count drops below (fits 360px). */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:mb-5">
          <p
            aria-live="polite"
            className="order-last w-full text-[14px] whitespace-nowrap text-neutral-500 tabular-nums sm:order-none sm:w-auto"
          >
            {status === "loading" ? "Duke kërkuar…" : countLabel(total)}
          </p>
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:flex-none lg:justify-end">
            <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
              <SheetTrigger
                render={<Button variant="outline" className="bg-white px-3.5 lg:hidden" />}
              >
                <SlidersHorizontal className="size-4 text-neutral-500" aria-hidden />
                Filtrat
                {activeCount > 0 && (
                  <span className="grid size-5 place-items-center rounded-full bg-brand text-[11px] font-bold text-white">
                    {activeCount}
                  </span>
                )}
              </SheetTrigger>
              <SheetContent
                side="bottom"
                className="max-h-[88svh] gap-0 overflow-y-auto rounded-t-[24px] border-0 bg-white p-2 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_-24px_60px_-18px_rgba(20,20,20,.34)]"
              >
                <SheetTitle className="sr-only">Filtrat</SheetTitle>
                <span
                  aria-hidden
                  className="mx-auto mt-1 mb-3 block h-1 w-10 rounded-full bg-black/10"
                />
                {panel("pb-3", "pr-12")}
                <div className="sticky bottom-0 bg-white px-3 pt-2">
                  <Button
                    size="lg"
                    className="w-full"
                    onClick={() => setSheetOpen(false)}
                  >
                    {status === "loading"
                      ? "Duke kërkuar…"
                      : `Shfaq ${countLabel(total)}`}
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
            <SortMenu
              value={filters.sort}
              options={sorts}
              onChange={(sort) => apply({ ...filters, sort, page: 1 })}
            />
          </div>
        </div>

        {status === "error" ? (
          <div className={`${CARD} grid justify-items-center gap-3 px-6 py-14 text-center`}>
            <h2 className="text-[18px] font-bold text-ink">
              Produktet nuk u ngarkuan
            </h2>
            <p className="max-w-[40ch] text-[15px] text-neutral-500">
              Kontrolloni lidhjen me internetin dhe provoni përsëri.
            </p>
            <Button variant="ink" className="mt-2" onClick={() => void load(filters)}>
              <RotateCcw aria-hidden />
              Provo përsëri
            </Button>
          </div>
        ) : status === "loading" ? (
          <div
            role="status"
            aria-label="Duke ngarkuar produktet"
            className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:gap-5 xl:grid-cols-4"
          >
            <ProductCardsSkeleton count={Math.min(8, Math.max(items.length, 4))} />
          </div>
        ) : items.length === 0 ? (
          <div className={`${CARD} grid justify-items-center gap-3 px-6 py-14 text-center`}>
            <span className="grid size-16 place-items-center rounded-full bg-surface">
              <PackageSearch className="size-7 text-neutral-400" aria-hidden />
            </span>
            {total > 0 ? (
              // A page past the end (old or edited link): offer page 1 instead of "no products".
              <>
                <h2 className="text-[18px] font-bold text-ink">Kjo faqe nuk ka produkte</h2>
                <p className="max-w-[42ch] text-[15px] text-neutral-500">
                  Lista ka më pak faqe. Kthehuni te faqja e parë.
                </p>
                <Button variant="ink" className="mt-2" onClick={() => apply({ ...filters, page: 1 })}>
                  Shko te faqja 1
                </Button>
              </>
            ) : (
              <>
                <h2 className="text-[18px] font-bold text-ink">{emptyTitle}</h2>
                <p className="max-w-[42ch] text-[15px] text-neutral-500">
                  {activeCount > 0
                    ? "Provoni të ndryshoni ose të pastroni filtrat."
                    : "Së shpejti do të shtojmë produkte të reja këtu."}
                </p>
                {activeCount > 0 && (
                  <Button variant="ink" className="mt-2" onClick={clear}>
                    Pastro filtrat
                  </Button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:gap-5 xl:grid-cols-4">
            {items.map((p) => (
              <ProductCard key={p.id} product={p} sizes={CARD_SIZES} />
            ))}
          </div>
        )}

        {status !== "error" && (
          <Pagination
            page={filters.page}
            pages={pages}
            onPage={(page) => apply({ ...filters, page }, true)}
          />
        )}
      </div>
    </div>
  );
}
