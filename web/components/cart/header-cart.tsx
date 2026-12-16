"use client";

import { ShoppingBag } from "lucide-react";
import Link from "next/link";

import { cartCount, cartSubtotal, useCart } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";

/** Live cart pill in the header: count badge + subtotal. */
export function HeaderCart() {
  const items = useCart((s) => s.items);
  const count = cartCount(items);
  const total = cartSubtotal(items);

  return (
    <Link
      href="/shporta"
      aria-label={`Shporta, ${count} produkte, ${formatPrice(total)}`}
      className="flex h-11 items-center gap-2.5 rounded-full bg-brand pr-4 pl-1.5 text-white transition-colors hover:bg-brand-deep max-sm:size-11 max-sm:justify-center max-sm:p-0"
    >
      <span className="relative grid size-8 place-items-center rounded-full bg-white/15 max-sm:bg-transparent">
        <ShoppingBag className="size-[18px]" aria-hidden />
        <span
          key={count}
          className="absolute -top-1 -right-1 grid h-[18px] min-w-[18px] animate-[cart-pop_.35s_ease-out] place-items-center rounded-full bg-white px-1 text-[10.5px] font-bold text-brand"
        >
          {count}
        </span>
      </span>
      <span className="text-[13.5px] font-semibold tabular-nums max-sm:hidden">
        {formatPrice(total)}
      </span>
    </Link>
  );
}
