"use client";

import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { site } from "@/lib/site";

/**
 * Guest cart kept in the browser (localStorage). Prices stored here are a display snapshot only:
 * `POST /cart/quote` and checkout recalculate everything on the server (CLAUDE.md: never trust
 * browser prices).
 */
export type CartItem = {
  productId: number;
  slug: string;
  name: string;
  image: string | null;
  /** What the customer pays per unit right now (sale price if on sale). */
  unitPriceCents: number;
  /** Regular price, to show the struck-through price when on sale. */
  regularPriceCents: number;
  qty: number;
  maxQty: number;
};

export type CartProduct = Omit<CartItem, "qty">;

/** Why the server changed or rejected a cart line (`POST /cart/quote`). */
export type CartQuoteIssue = "unavailable" | "insufficient_stock" | "price_changed";

/** One line of the server's quote; prices here are authoritative, unlike `CartItem`'s snapshot. */
export type CartQuoteLine = {
  productId: number;
  slug: string;
  name: string;
  image: string | null;
  unitPriceCents: number;
  regularPriceCents: number;
  /** May be lower than requested (clamped to `availableQty`). */
  qty: number;
  availableQty: number;
  lineTotalCents: number;
  issue: CartQuoteIssue | null;
};

export type CartQuote = {
  lines: CartQuoteLine[];
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  freeDeliveryThresholdCents: number;
};

export const MAX_QTY_PER_LINE = 10;

type CartState = {
  items: CartItem[];
  /** UI only (not persisted): the drawer that confirms an add. */
  drawerOpen: boolean;
  lastAddedId: number | null;
  add: (product: CartProduct, qty?: number) => void;
  setQty: (productId: number, qty: number) => void;
  remove: (productId: number) => void;
  clear: () => void;
  setDrawerOpen: (open: boolean) => void;
};

const clampQty = (qty: number, max: number) =>
  Math.max(1, Math.min(Math.floor(qty) || 1, max));

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      drawerOpen: false,
      lastAddedId: null,
      add: (product, qty = 1) =>
        set((state) => {
          const max = Math.max(1, Math.min(product.maxQty, MAX_QTY_PER_LINE));
          const existing = state.items.find(
            (i) => i.productId === product.productId,
          );
          const items = existing
            ? state.items.map((i) =>
                i.productId === product.productId
                  ? {
                      ...i,
                      ...product,
                      maxQty: max,
                      qty: clampQty(i.qty + qty, max),
                    }
                  : i,
              )
            : [
                ...state.items,
                { ...product, maxQty: max, qty: clampQty(qty, max) },
              ];
          return { items, drawerOpen: true, lastAddedId: product.productId };
        }),
      setQty: (productId, qty) =>
        set((state) => ({
          items: state.items.map((i) =>
            i.productId === productId
              ? { ...i, qty: clampQty(qty, i.maxQty) }
              : i,
          ),
        })),
      remove: (productId) =>
        set((state) => ({
          items: state.items.filter((i) => i.productId !== productId),
        })),
      clear: () => set({ items: [] }),
      setDrawerOpen: (open) => set({ drawerOpen: open }),
    }),
    {
      name: "vpd-cart",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ items: state.items }),
      // Hydrate after mount (see CartHydrator) so static HTML and the first client render match.
      skipHydration: true,
    },
  ),
);

export const cartCount = (items: CartItem[]) =>
  items.reduce((n, i) => n + i.qty, 0);
export const cartSubtotal = (items: CartItem[]) =>
  items.reduce((n, i) => n + i.qty * i.unitPriceCents, 0);

/** Delivery fee as the shop will quote it; the server has the final say at checkout. */
export function deliveryFor(subtotalCents: number) {
  const free = subtotalCents >= site.freeDeliveryThresholdCents;
  return {
    feeCents: subtotalCents === 0 || free ? 0 : site.deliveryFeeCents,
    missingForFreeCents: free
      ? 0
      : site.freeDeliveryThresholdCents - subtotalCents,
    progress: Math.min(1, subtotalCents / site.freeDeliveryThresholdCents),
  };
}

/** True once the saved cart has been loaded from localStorage. */
export function useCartHydrated() {
  return useSyncExternalStore(
    (cb) => useCart.persist.onFinishHydration(cb),
    () => useCart.persist.hasHydrated(),
    () => false,
  );
}
