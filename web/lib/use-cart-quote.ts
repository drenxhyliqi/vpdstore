"use client";

import { useCallback, useEffect, useRef } from "react";

import { quoteCart } from "@/lib/api/browser";
import { ApiRequestError } from "@/lib/api/errors";
import { useCart } from "@/lib/cart-store";

/**
 * Returns `requote()`, which sends the saved cart to `POST /cart/quote` straight from the browser
 * (no Next route, no Vercel function) and applies the answer to the cart store. Callers invoke it
 * on specific moments only (cart page opens, checkout opens, review step); there is no timer and
 * no retry. A new call aborts the previous one, and unmounting aborts the one in flight. On failure
 * the cart keeps its last known values and `quote.status` becomes "error".
 */
export function useCartQuote() {
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  return useCallback(async () => {
    controller.current?.abort();
    const { items, setQuoteStatus, applyQuote } = useCart.getState();
    if (items.length === 0) return;
    const c = new AbortController();
    controller.current = c;
    setQuoteStatus("loading");
    try {
      const quote = await quoteCart(items, c.signal);
      if (!c.signal.aborted) applyQuote(quote);
    } catch (err) {
      if (c.signal.aborted || (err instanceof ApiRequestError && err.aborted)) {
        // Unmounted (not replaced by a newer call): don't leave the status on "loading".
        if (controller.current === c) {
          setQuoteStatus(useCart.getState().quote.quote ? "ok" : "idle");
        }
        return;
      }
      setQuoteStatus("error");
    }
  }, []);
}
