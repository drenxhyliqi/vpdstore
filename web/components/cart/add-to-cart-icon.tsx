"use client";

import { ShoppingBag } from "lucide-react";

import { type CartProduct, useCart } from "@/lib/cart-store";
import { cn } from "@/lib/utils";

/** Round quick-add button used on product cards. */
export function AddToCartIcon({
  product,
  disabled,
  className,
}: {
  product: CartProduct;
  disabled?: boolean;
  className?: string;
}) {
  const add = useCart((s) => s.add);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => add(product, 1)}
      aria-label={
        disabled
          ? `${product.name} nuk është në stok`
          : `Shto ${product.name} në shportë`
      }
      className={className}
    >
      <ShoppingBag className={cn("size-[18px]")} aria-hidden />
    </button>
  );
}
