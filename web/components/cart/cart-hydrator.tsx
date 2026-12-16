"use client";

import { useEffect } from "react";

import { useCart } from "@/lib/cart-store";
import { useWishlist } from "@/lib/wishlist-store";

const STORES = { "vpd-cart": useCart, "vpd-wishlist": useWishlist } as const;

/** Loads the saved cart and wishlist from localStorage after mount, and keeps open tabs in sync. */
export function CartHydrator() {
  useEffect(() => {
    for (const store of Object.values(STORES)) void store.persist.rehydrate();
    const onStorage = (e: StorageEvent) => {
      const store = STORES[e.key as keyof typeof STORES];
      if (store) void store.persist.rehydrate();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  return null;
}
