"use client";

import { Truck } from "lucide-react";

import { type DeliveryRules, deliveryFor } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";

/**
 * "Edhe X € për dërgesë falas" with a progress bar (PLAN.md §6, cart page). `rules` come from
 * `useCartTotals` (settings, or the last quote's threshold).
 */
export function FreeDelivery({
  subtotalCents,
  rules,
}: {
  subtotalCents: number;
  rules: DeliveryRules;
}) {
  const { missingForFreeCents, progress } = deliveryFor(subtotalCents, rules);
  return (
    <div className="grid gap-2">
      <p className="flex items-center gap-2 text-[13.5px] text-ink">
        <Truck className="size-4 shrink-0 text-brand" aria-hidden />
        {missingForFreeCents > 0 ? (
          <span>
            Edhe{" "}
            <strong className="font-semibold tabular-nums">
              {formatPrice(missingForFreeCents)}
            </strong>{" "}
            për dërgesë falas
          </span>
        ) : (
          <strong className="font-semibold">Dërgesa është falas!</strong>
        )}
      </p>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-black/[.07]"
        aria-hidden
      >
        <div
          className="h-full rounded-full bg-brand transition-[width] duration-500"
          style={{ width: `${progress * 100}%` }}
        />
      </div>
    </div>
  );
}
