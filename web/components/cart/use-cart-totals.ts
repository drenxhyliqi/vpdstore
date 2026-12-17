"use client";

import { useDeliveryRules } from "@/components/layout/store-settings";
import { type CartItem, cartTotals, useCart } from "@/lib/cart-store";

/** Subtotal, delivery and total for `items`, using the last quote and `/settings/public`. */
export function useCartTotals(items: CartItem[]) {
  const quote = useCart((s) => s.quote.quote);
  const settings = useDeliveryRules();
  return cartTotals(items, quote, settings);
}
