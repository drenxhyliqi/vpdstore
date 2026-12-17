"use client";

import { ChevronDown, ImageOff } from "lucide-react";
import Image from "next/image";

import { FreeDelivery } from "@/components/cart/free-delivery";
import { useCartTotals } from "@/components/cart/use-cart-totals";
import type { CartItem } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

function Lines({ items }: { items: CartItem[] }) {
  return (
    <ul className="grid gap-3">
      {items.map((i) => (
        <li key={i.productId} className="flex items-center gap-3">
          <span
            className={cn(
              "relative size-14 shrink-0 overflow-hidden rounded-lg bg-surface",
              i.unavailable && "opacity-50",
            )}
          >
            {i.image ? (
              <Image
                src={i.image}
                alt=""
                fill
                sizes="56px"
                className="object-cover"
              />
            ) : (
              <ImageOff
                className="m-auto h-full size-5 text-black/20"
                aria-hidden
              />
            )}
            <span className="absolute top-0.5 right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-bold text-white">
              {i.qty}
            </span>
          </span>
          <span
            className={cn(
              "line-clamp-2 min-w-0 flex-1 text-[13.5px] leading-snug",
              i.unavailable ? "text-neutral-500" : "text-ink",
            )}
          >
            {i.name}
          </span>
          {i.unavailable ? (
            <span className="rounded-md bg-neutral-500 px-2 py-1 text-[12px] leading-none font-semibold text-white">
              E shitur
            </span>
          ) : (
            <span className="text-[14px] font-semibold tabular-nums">
              {formatPrice(i.unitPriceCents * i.qty)}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Totals({ items }: { items: CartItem[] }) {
  const {
    subtotalCents: subtotal,
    feeCents,
    totalCents,
  } = useCartTotals(items);
  return (
    <dl className="grid gap-2.5 text-[14.5px]">
      <div className="flex justify-between">
        <dt className="text-neutral-600">Nëntotali</dt>
        <dd className="font-semibold tabular-nums">{formatPrice(subtotal)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-neutral-600">Dërgesa</dt>
        <dd className="font-semibold tabular-nums">
          {feeCents === 0 ? (
            <span className="text-emerald-700">Falas</span>
          ) : (
            formatPrice(feeCents)
          )}
        </dd>
      </div>
      <div className="flex items-baseline justify-between border-t border-black/[.08] pt-3">
        <dt className="font-semibold text-ink">Totali</dt>
        <dd className="text-[22px] font-bold tabular-nums">
          {formatPrice(totalCents)}
        </dd>
      </div>
      <p className="text-[12.5px] text-neutral-500">
        Paguani me para në dorë kur ta merrni porosinë.
      </p>
    </dl>
  );
}

/** Desktop: sticky card on the right. */
export function OrderSummary({ items }: { items: CartItem[] }) {
  const { subtotalCents, rules } = useCartTotals(items);
  return (
    <div className="grid gap-5">
      <h2 className="text-[17px] font-bold text-ink">Porosia juaj</h2>
      <Lines items={items} />
      <FreeDelivery subtotalCents={subtotalCents} rules={rules} />
      <Totals items={items} />
    </div>
  );
}

/** Phones: collapsed bar above the form that opens the same summary. */
export function OrderSummaryMobile({ items }: { items: CartItem[] }) {
  const { totalCents } = useCartTotals(items);
  return (
    <details className="group rounded-xl bg-white shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)] lg:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
          Shfaq përmbledhjen
          <ChevronDown
            className="size-4 transition-transform group-open:rotate-180"
            aria-hidden
          />
        </span>
        <span className="text-[16px] font-bold tabular-nums">
          {formatPrice(totalCents)}
        </span>
      </summary>
      <div className="grid gap-4 border-t border-black/[.06] px-4 pt-4 pb-4">
        <Lines items={items} />
        <Totals items={items} />
      </div>
    </details>
  );
}
