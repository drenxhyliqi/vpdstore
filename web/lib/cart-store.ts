"use client";

import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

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
  /**
   * Set by the last `POST /cart/quote` when the product can no longer be bought (inactive,
   * deleted, hidden or out of stock). Such a line is excluded from totals and blocks checkout
   * until the customer removes it.
   */
  unavailable?: boolean;
};

export type CartProduct = Omit<CartItem, "qty" | "unavailable">;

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

/** State of the last `POST /cart/quote` (UI only, never persisted). */
export type QuoteState = {
  status: "idle" | "loading" | "ok" | "error";
  /** Last successful quote; totals use it while the cart still matches it. */
  quote: CartQuote | null;
  /** Short Albanian notes about what the last quote changed (clamped quantities, new prices). */
  notices: string[];
};

type CartState = {
  items: CartItem[];
  /** UI only (not persisted): the drawer that confirms an add. */
  drawerOpen: boolean;
  lastAddedId: number | null;
  quote: QuoteState;
  add: (product: CartProduct, qty?: number) => void;
  setQty: (productId: number, qty: number) => void;
  remove: (productId: number) => void;
  removeUnavailable: () => void;
  clear: () => void;
  setDrawerOpen: (open: boolean) => void;
  setQuoteStatus: (status: QuoteState["status"]) => void;
  /** Applies a server quote to the saved lines (prices, stock limits, availability). */
  applyQuote: (quote: CartQuote) => void;
};

const IDLE_QUOTE: QuoteState = { status: "idle", quote: null, notices: [] };

const clampQty = (qty: number, max: number) =>
  Math.max(1, Math.min(Math.floor(qty) || 1, max));

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      drawerOpen: false,
      lastAddedId: null,
      quote: IDLE_QUOTE,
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
                      unavailable: false,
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
      removeUnavailable: () =>
        set((state) => ({
          items: state.items.filter((i) => !i.unavailable),
        })),
      clear: () => set({ items: [], quote: IDLE_QUOTE }),
      setDrawerOpen: (open) => set({ drawerOpen: open }),
      setQuoteStatus: (status) =>
        set((state) => ({ quote: { ...state.quote, status } })),
      applyQuote: (quote) =>
        set((state) => {
          const { items, notices } = reconcileWithQuote(state.items, quote);
          return { items, quote: { status: "ok", quote, notices } };
        }),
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
/** Only what can be bought now: lines the last quote marked unavailable don't count. */
export const cartSubtotal = (items: CartItem[]) =>
  items.reduce((n, i) => (i.unavailable ? n : n + i.qty * i.unitPriceCents), 0);

export const purchasableItems = (items: CartItem[]) =>
  items.filter((i) => !i.unavailable);

/** Delivery rules from `GET /settings/public` (or the last quote's threshold). */
export type DeliveryRules = { feeCents: number; thresholdCents: number };

/** Delivery fee as the shop will quote it; the server has the final say at checkout. */
export function deliveryFor(subtotalCents: number, rules: DeliveryRules) {
  const free = subtotalCents >= rules.thresholdCents;
  return {
    feeCents: subtotalCents === 0 || free ? 0 : rules.feeCents,
    missingForFreeCents: free ? 0 : rules.thresholdCents - subtotalCents,
    progress:
      rules.thresholdCents > 0
        ? Math.min(1, subtotalCents / rules.thresholdCents)
        : 1,
  };
}

/**
 * Subtotal, delivery and total for the cart as shown. Right after a quote the lines carry the
 * quoted prices, so the subtotal equals the server's and the quote's delivery fee is used as is.
 * After a quantity change (no new quote) the same rules are applied to the last quoted prices.
 */
export function cartTotals(
  items: CartItem[],
  quote: CartQuote | null,
  settings: DeliveryRules,
) {
  const subtotalCents = cartSubtotal(items);
  const rules: DeliveryRules = {
    feeCents: settings.feeCents,
    thresholdCents: quote?.freeDeliveryThresholdCents ?? settings.thresholdCents,
  };
  const delivery = deliveryFor(subtotalCents, rules);
  const feeCents =
    quote && quote.subtotalCents === subtotalCents
      ? quote.deliveryFeeCents
      : delivery.feeCents;
  return {
    subtotalCents,
    feeCents,
    totalCents: subtotalCents + feeCents,
    rules,
  };
}

/**
 * Merges a quote into the saved lines. Works per product id against the *current* lines, so a
 * quantity changed while the request was in flight is kept unless stock no longer allows it.
 */
function reconcileWithQuote(
  items: CartItem[],
  quote: CartQuote,
): { items: CartItem[]; notices: string[] } {
  const byId = new Map(quote.lines.map((l) => [l.productId, l]));
  const notices: string[] = [];
  const next = items.map((item): CartItem => {
    const line = byId.get(item.productId);
    if (!line) return item; // added after the request was sent
    if (line.issue === "unavailable" || line.availableQty <= 0) {
      // An unknown id comes back with an empty name: keep the customer's own copy then.
      return line.name
        ? { ...item, slug: line.slug || item.slug, name: line.name, unavailable: true }
        : { ...item, unavailable: true };
    }
    const maxQty = Math.max(1, Math.min(line.availableQty, MAX_QTY_PER_LINE));
    const qty = Math.min(item.qty, maxQty);
    const name = line.name || item.name;
    if (qty < item.qty) {
      notices.push(
        qty === 1
          ? `Nga «${name}» ka mbetur vetëm 1 copë. Sasia u ul në 1.`
          : `Nga «${name}» kanë mbetur vetëm ${qty} copë. Sasia u ul në ${qty}.`,
      );
    }
    if (line.unitPriceCents !== item.unitPriceCents) {
      notices.push(`Çmimi i «${name}» ka ndryshuar.`);
    }
    return {
      ...item,
      slug: line.slug || item.slug,
      name,
      image: line.image ?? item.image,
      unitPriceCents: line.unitPriceCents,
      regularPriceCents: line.regularPriceCents,
      qty,
      maxQty,
      unavailable: false,
    };
  });
  return { items: next, notices };
}

/** True once the saved cart has been loaded from localStorage. */
export function useCartHydrated() {
  return useSyncExternalStore(
    (cb) => useCart.persist.onFinishHydration(cb),
    () => useCart.persist.hasHydrated(),
    () => false,
  );
}
