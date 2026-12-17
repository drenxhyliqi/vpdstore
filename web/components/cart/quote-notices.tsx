"use client";

import { CircleAlert, Info } from "lucide-react";

import { useCart } from "@/lib/cart-store";
import { cn } from "@/lib/utils";

/**
 * What the last `POST /cart/quote` changed (clamped quantities, new prices), the lines that can no
 * longer be bought (with a one-click remove), or a quiet note when the quote failed: the cart stays
 * usable with its last known values and the server decides at checkout.
 */
export function QuoteNotices({ className }: { className?: string }) {
  const status = useCart((s) => s.quote.status);
  const notices = useCart((s) => s.quote.notices);
  const unavailable = useCart((s) => s.items.filter((i) => i.unavailable).length);
  const removeUnavailable = useCart((s) => s.removeUnavailable);

  if (status !== "error" && notices.length === 0 && unavailable === 0) return null;

  return (
    <div className={cn("grid gap-2", className)} aria-live="polite">
      {unavailable > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand/[.08] p-3.5 text-[14px] font-medium text-brand-deep">
          <p className="flex items-center gap-2">
            <CircleAlert className="size-4 shrink-0" aria-hidden />
            {unavailable === 1
              ? "Një produkt nuk është më në shitje."
              : `${unavailable} produkte nuk janë më në shitje.`}
          </p>
          <button
            type="button"
            onClick={removeUnavailable}
            className="cursor-pointer font-semibold underline underline-offset-2 hover:text-brand"
          >
            {unavailable === 1 ? "Hiqe" : "Hiqi"}
          </button>
        </div>
      )}
      {notices.length > 0 && (
        <ul className="grid gap-1 rounded-xl bg-brand/[.08] p-3.5 text-[14px] font-medium text-brand-deep">
          {notices.map((n) => (
            <li key={n} className="flex items-start gap-2">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {n}
            </li>
          ))}
        </ul>
      )}
      {status === "error" && (
        <p className="flex items-start gap-2 rounded-lg bg-surface p-3 text-[13.5px] text-neutral-600">
          <Info className="mt-0.5 size-4 shrink-0 text-neutral-400" aria-hidden />
          Nuk arritëm t&apos;i kontrollojmë çmimet dhe stokun tani. Çmimet
          përfundimtare konfirmohen kur dërgoni porosinë.
        </p>
      )}
    </div>
  );
}
