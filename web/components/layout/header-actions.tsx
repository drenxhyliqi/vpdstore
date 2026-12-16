import { HeaderCart } from "@/components/cart/header-cart";
import { HeaderWishlist } from "@/components/wishlist/header-wishlist";

/** Wishlist (opens a drawer) and cart; both read live client stores. */
export function HeaderActions() {
  return (
    <div className="flex items-center gap-1.5">
      <HeaderWishlist />
      <HeaderCart />
    </div>
  );
}
