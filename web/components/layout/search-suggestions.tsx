"use client";

import { ArrowRight, ImageOff, LayoutGrid } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { Skeleton } from "@/components/skeletons/skeleton";
import { formatPrice } from "@/lib/format";
import type { ProductCardData } from "@/lib/products";
import { cn } from "@/lib/utils";

export type SuggestionOption =
  | { kind: "product"; key: string; href: string; product: ProductCardData }
  | { kind: "category"; key: string; href: string; label: string }
  | { kind: "all"; key: string; href: string; label: string };

const OPTION =
  "flex cursor-pointer items-center gap-3 rounded-[14px] px-2.5 text-ink outline-none transition-colors aria-selected:bg-black/5";
const GROUP_LABEL =
  "px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-[0.06em] text-neutral-500 uppercase";

function ProductRow({ product: p }: { product: ProductCardData }) {
  return (
    <>
      <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-surface">
        {p.imageUrl ? (
          <Image src={p.imageUrl} alt="" fill sizes="48px" className="object-cover" />
        ) : (
          <ImageOff className="m-auto size-5 h-full text-black/[.15]" aria-hidden />
        )}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-[14px] font-medium">{p.name}</span>
        <span className="flex items-baseline gap-2 text-[13.5px] tabular-nums">
          {p.salePriceCents !== null ? (
            <>
              <span className="font-bold text-brand">{formatPrice(p.salePriceCents)}</span>
              <span className="text-[12.5px] text-neutral-400 line-through">
                {formatPrice(p.priceCents)}
              </span>
            </>
          ) : (
            <span className="font-bold">{formatPrice(p.priceCents)}</span>
          )}
          {!p.inStock && <span className="text-[12px] text-neutral-500">E shitur</span>}
        </span>
      </span>
    </>
  );
}

/**
 * Typeahead popup (ARIA combobox listbox). Options are real links, so middle-click and "open in new
 * tab" work; `tabIndex={-1}` keeps Tab on the input, the arrow keys move `aria-activedescendant`.
 * `onMouseDown` prevents the input from losing focus before the click lands.
 */
export function SearchSuggestionsList({
  id,
  optionId,
  hidden,
  loading,
  options,
  active,
  onHover,
  onPick,
}: {
  id: string;
  optionId: (i: number) => string;
  hidden: boolean;
  loading: boolean;
  options: SuggestionOption[];
  active: number;
  onHover: (i: number) => void;
  onPick: (href: string) => void;
}) {
  const products = options.filter((o) => o.kind === "product").length;
  const firstCategory = options.findIndex((o) => o.kind === "category");

  const option = (o: SuggestionOption, i: number, className: string, body: React.ReactNode) => (
    <Link
      key={o.key}
      id={optionId(i)}
      href={o.href}
      role="option"
      tabIndex={-1}
      aria-selected={i === active}
      onMouseDown={(e) => e.preventDefault()}
      onMouseEnter={() => onHover(i)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        onPick(o.href);
      }}
      className={cn(OPTION, className)}
    >
      {body}
    </Link>
  );

  return (
    <div
      className={cn(
        "absolute inset-x-0 top-full z-50 mt-2 max-h-[min(70svh,560px)] overflow-y-auto rounded-[20px] bg-white p-1.5 text-left shadow-[0_24px_60px_-18px_rgba(20,20,20,.34),0_2px_6px_rgba(20,20,20,.08),inset_0_0_0_1px_rgba(26,26,26,.08)]",
        hidden && "hidden",
      )}
    >
      <p className="sr-only" aria-live="polite">
        {hidden || loading
          ? ""
          : products === 0
            ? "Asnjë produkt nuk u gjet"
            : products === 1
              ? "1 produkt u gjet"
              : `${products} produkte u gjetën`}
      </p>
      {!hidden && !loading && products === 0 && firstCategory < 0 && (
        <p className="px-2.5 py-3 text-[14px] text-neutral-500">
          Nuk u gjet asnjë produkt. Provoni një fjalë tjetër.
        </p>
      )}
      <div id={id} role="listbox" aria-label="Sugjerimet e kërkimit">
        {loading && (
          <div aria-hidden className="grid gap-1 p-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 px-1.5 py-1.5">
                <Skeleton className="size-12 rounded-lg" />
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-3.5 w-[70%]" />
                  <Skeleton className="h-3.5 w-[30%]" />
                </div>
              </div>
            ))}
          </div>
        )}
        {products > 0 && (
          <div role="group" aria-labelledby={`${id}-products`}>
            <p id={`${id}-products`} className={GROUP_LABEL}>
              Produktet
            </p>
            {options.map((o, i) =>
              o.kind === "product" ? option(o, i, "py-1.5", <ProductRow product={o.product} />) : null,
            )}
          </div>
        )}
        {firstCategory >= 0 && (
          <div role="group" aria-labelledby={`${id}-categories`}>
            <p id={`${id}-categories`} className={GROUP_LABEL}>
              Kategoritë
            </p>
            {options.map((o, i) =>
              o.kind === "category"
                ? option(
                    o,
                    i,
                    "h-11 text-[14px] font-semibold",
                    <>
                      <LayoutGrid className="size-[18px] text-brand" aria-hidden />
                      {o.label}
                    </>,
                  )
                : null,
            )}
          </div>
        )}
        {(products > 0 || firstCategory >= 0) && (
          <div aria-hidden className="mx-2.5 my-1 h-px bg-black/[.06]" />
        )}
        {options.map((o, i) =>
          o.kind === "all"
            ? option(
                o,
                i,
                "h-11 justify-between text-[13.5px] font-semibold",
                <>
                  <span className="truncate">
                    Shiko të gjitha rezultatet për “{o.label}”
                  </span>
                  <ArrowRight className="size-4 shrink-0" aria-hidden />
                </>,
              )
            : null,
        )}
      </div>
    </div>
  );
}
