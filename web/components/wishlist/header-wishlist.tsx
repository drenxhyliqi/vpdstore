"use client";

import { Heart } from "lucide-react";

import { useWishlist } from "@/lib/wishlist-store";

/** Header heart: opens the wishlist drawer (no page). */
export function HeaderWishlist() {
  const count = useWishlist((s) => s.items.length);
  const open = useWishlist((s) => s.setDrawerOpen);
  return (
    <button
      type="button"
      onClick={() => open(true)}
      aria-label={`Lista e dëshirave, ${count} produkte`}
      aria-haspopup="dialog"
      className="relative grid size-11 cursor-pointer place-items-center rounded-full text-ink transition-colors hover:bg-black/5"
    >
      <Heart className="size-5" aria-hidden />
      {count > 0 && (
        <span
          key={count}
          className="absolute top-1.5 right-1.5 grid h-[18px] min-w-[18px] animate-[cart-pop_.35s_ease-out] place-items-center rounded-full bg-brand px-1 text-[10.5px] font-bold text-white shadow-[0_0_0_2px_#fff]"
        >
          {count}
        </span>
      )}
    </button>
  );
}

/** Footer/text link variant that opens the same drawer. */
export function OpenWishlistLink({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const open = useWishlist((s) => s.setDrawerOpen);
  return (
    <button
      type="button"
      onClick={() => open(true)}
      aria-haspopup="dialog"
      className={`cursor-pointer text-left ${className ?? ""}`}
    >
      {children}
    </button>
  );
}
