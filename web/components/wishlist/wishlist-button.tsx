"use client";

import { Heart } from "lucide-react";

import {
  useInWishlist,
  useWishlist,
  type WishlistItem,
} from "@/lib/wishlist-store";
import { cn } from "@/lib/utils";

/**
 * Heart toggle. `icon` is a round button (cards, order bar); `text` adds the label (product page).
 * Filled red when the product is in the wishlist.
 */
export function WishlistButton({
  item,
  variant = "icon",
  className,
}: {
  item: WishlistItem;
  variant?: "icon" | "text";
  className?: string;
}) {
  const saved = useInWishlist(item.productId);
  const toggle = useWishlist((s) => s.toggle);
  const label = saved
    ? `Hiq ${item.name} nga lista e dëshirave`
    : `Shto ${item.name} në listën e dëshirave`;

  return (
    <button
      type="button"
      onClick={() => toggle(item)}
      aria-pressed={saved}
      aria-label={variant === "icon" ? label : undefined}
      className={className}
    >
      <Heart
        key={String(saved)}
        className={cn(
          "size-[18px] transition-colors",
          saved && "animate-[cart-pop_.35s_ease-out] fill-brand text-brand",
        )}
        aria-hidden
      />
      {variant === "text" && (
        <span>
          {saved ? "Në listën e dëshirave" : "Shto te lista e dëshirave"}
        </span>
      )}
    </button>
  );
}
