"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/** Guest wishlist kept in the browser (localStorage), opened as a drawer, never a page. */
export type WishlistItem = {
  productId: number;
  slug: string;
  name: string;
  image: string | null;
  priceCents: number;
  salePriceCents: number | null;
  inStock: boolean;
};

type WishlistState = {
  items: WishlistItem[];
  drawerOpen: boolean;
  toggle: (item: WishlistItem) => void;
  remove: (productId: number) => void;
  setDrawerOpen: (open: boolean) => void;
};

export const useWishlist = create<WishlistState>()(
  persist(
    (set) => ({
      items: [],
      drawerOpen: false,
      // Newest first.
      toggle: (item) =>
        set((s) =>
          s.items.some((i) => i.productId === item.productId)
            ? { items: s.items.filter((i) => i.productId !== item.productId) }
            : { items: [item, ...s.items] },
        ),
      remove: (productId) =>
        set((s) => ({
          items: s.items.filter((i) => i.productId !== productId),
        })),
      setDrawerOpen: (open) => set({ drawerOpen: open }),
    }),
    {
      name: "vpd-wishlist",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ items: s.items }),
      skipHydration: true,
    },
  ),
);

export const useInWishlist = (productId: number) =>
  useWishlist((s) => s.items.some((i) => i.productId === productId));
