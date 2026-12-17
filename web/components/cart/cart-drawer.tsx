"use client";

import { CircleCheck, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cartCount, useCart } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";

import { CartLine } from "./cart-line";
import { FreeDelivery } from "./free-delivery";
import { useCartTotals } from "./use-cart-totals";

/** Floating card from the right, opened when a product is added (Corbel drawer style). */
export function CartDrawer() {
  const open = useCart((s) => s.drawerOpen);
  const setOpen = useCart((s) => s.setDrawerOpen);
  const items = useCart((s) => s.items);
  const lastAddedId = useCart((s) => s.lastAddedId);
  const { subtotalCents: subtotal, rules } = useCartTotals(items);
  const count = cartCount(items);
  const close = () => setOpen(false);
  // Focus the heading on open (screen readers announce it) instead of outlining the first link.
  const heading = useRef<HTMLDivElement>(null);
  // Newest addition on top so the customer sees what just went in.
  const ordered = [...items].sort(
    (a, b) =>
      Number(b.productId === lastAddedId) - Number(a.productId === lastAddedId),
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        initialFocus={heading}
        className="flex flex-col gap-0 rounded-[24px] bg-white p-0 shadow-[0_24px_60px_-18px_rgba(20,20,20,.34)] data-[side=right]:inset-y-3 data-[side=right]:right-3 data-[side=right]:h-auto data-[side=right]:w-[min(420px,calc(100vw-24px))] data-[side=right]:border-0 data-[side=right]:sm:max-w-[420px]"
      >
        <div
          ref={heading}
          tabIndex={-1}
          className="px-5 pt-5 pb-3 outline-none"
        >
          <SheetTitle className="flex items-center gap-2 text-[17px] font-bold">
            {lastAddedId !== null &&
            items.some((i) => i.productId === lastAddedId) ? (
              <>
                <CircleCheck className="size-5 text-emerald-600" aria-hidden />U
                shtua në shportë
              </>
            ) : (
              <>
                <ShoppingBag className="size-5" aria-hidden />
                Shporta
              </>
            )}
          </SheetTitle>
          <p className="mt-1 text-[13px] text-neutral-500">
            {count === 0
              ? "Shporta juaj është bosh."
              : count === 1
                ? "1 produkt në shportë"
                : `${count} produkte në shportë`}
          </p>
        </div>

        {items.length > 0 ? (
          <>
            <ul className="grid flex-1 content-start gap-1 overflow-y-auto px-3">
              {ordered.map((item) => (
                <CartLine
                  key={item.productId}
                  item={item}
                  compact
                  highlight={item.productId === lastAddedId}
                  onNavigate={close}
                />
              ))}
            </ul>
            <div className="grid gap-4 border-t border-black/[.07] p-5">
              <FreeDelivery subtotalCents={subtotal} rules={rules} />
              <p className="flex items-baseline justify-between text-[15px]">
                <span className="text-neutral-600">Nëntotali</span>
                <span className="text-[20px] font-bold tabular-nums">
                  {formatPrice(subtotal)}
                </span>
              </p>
              <div className="grid gap-2">
                <Link
                  href="/shporta"
                  onClick={close}
                  className="inline-flex h-12 items-center justify-center rounded-full bg-brand text-[15px] font-semibold text-white transition-colors hover:bg-brand-deep"
                >
                  Shiko shportën
                </Link>
                <button
                  type="button"
                  onClick={close}
                  className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full text-[15px] font-semibold text-ink transition-colors hover:bg-black/5"
                >
                  Vazhdo blerjen
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="grid flex-1 place-content-center justify-items-center gap-4 p-8 text-center">
            <span className="grid size-16 place-items-center rounded-full bg-surface">
              <ShoppingBag className="size-7 text-neutral-400" aria-hidden />
            </span>
            <button
              type="button"
              onClick={close}
              className="h-11 cursor-pointer rounded-full bg-ink px-6 text-[14px] font-semibold text-white hover:bg-brand"
            >
              Vazhdo blerjen
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
