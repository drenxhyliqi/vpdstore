import { ImageOff } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { AddToCartIcon } from "@/components/cart/add-to-cart-icon";
import { WishlistButton } from "@/components/wishlist/wishlist-button";
import { MAX_QTY_PER_LINE } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";
import { discountPercent, type ProductCardData } from "@/lib/products";
import { cn } from "@/lib/utils";

/*
 * Quick actions: always visible on small screens; on large screens (lg+) they slide in on hover
 * or when the card holds keyboard focus.
 */
const ACTIONS =
  "absolute top-3 right-3 z-[2] flex flex-col gap-2 transition-[opacity,translate] duration-300 ease-[cubic-bezier(.16,1,.3,1)] lg:translate-x-3 lg:opacity-0 lg:group-focus-within/card:translate-x-0 lg:group-focus-within/card:opacity-100 lg:group-hover/card:translate-x-0 lg:group-hover/card:opacity-100";
const ACTION_BTN =
  "grid size-9 cursor-pointer place-items-center rounded-full shadow-[0_8px_20px_-10px_rgba(0,0,0,.45)] transition-[background-color,color,scale] duration-200 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100 sm:size-10";

export function ProductCard({
  product,
  rank,
  sizes = "(min-width: 1024px) 15vw, (min-width: 768px) 30vw, 45vw",
  className,
}: {
  product: ProductCardData;
  /** Best-seller position, shown as a "#1" pill. */
  rank?: number;
  /** `sizes` for the photo; the default fits the 6-column homepage and related grids. */
  sizes?: string;
  className?: string;
}) {
  const off = discountPercent(product);
  const href = `/produkti/${product.slug}`;

  return (
    <article
      className={cn(
        "group/card relative flex flex-col overflow-hidden rounded-xl bg-white shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)] transition-[box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:shadow-[0_26px_50px_-26px_rgba(20,20,20,.42),inset_0_0_0_1px_rgba(26,26,26,.08)] has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ink",
        className,
      )}
    >
      <div
        className="skeleton relative aspect-[4/5] overflow-hidden" /* shimmer shows until the photo paints over it */
      >
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt=""
            fill
            sizes={sizes}
            className="object-cover transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] group-hover/card:scale-[1.05]"
          />
        ) : (
          <span className="grid size-full place-items-center bg-[radial-gradient(70%_70%_at_50%_45%,#fff,#f2f2f2)]">
            <ImageOff
              className="size-[30%] text-black/[.12]"
              strokeWidth={1.1}
              aria-hidden
            />
          </span>
        )}
        <div className="absolute top-3 left-0 flex flex-col items-start gap-1">
          {rank !== undefined && (
            <span className="rounded-r-md bg-ink px-2.5 py-1 text-[13px] leading-none font-bold text-white tabular-nums">
              #{rank}
            </span>
          )}
          {off !== null && (
            <span className="rounded-r-md bg-brand px-2.5 py-1 text-[13px] leading-none font-bold text-white tabular-nums">
              −{off}%
            </span>
          )}
          {!product.inStock && (
            <span className="rounded-r-md bg-neutral-500 px-2.5 py-1 text-[12px] leading-none font-semibold text-white">
              E shitur
            </span>
          )}
        </div>
      </div>

      {/* Quick actions: wishlist toggle + add to cart (both client stores). */}
      <div className={ACTIONS}>
        <WishlistButton
          item={{
            productId: product.id,
            slug: product.slug,
            name: product.name,
            image: product.imageUrl,
            priceCents: product.priceCents,
            salePriceCents: product.salePriceCents,
            inStock: product.inStock,
          }}
          className={cn(ACTION_BTN, "bg-white text-ink hover:text-brand")}
        />
        <AddToCartIcon
          product={{
            productId: product.id,
            slug: product.slug,
            name: product.name,
            image: product.imageUrl,
            unitPriceCents: product.salePriceCents ?? product.priceCents,
            regularPriceCents: product.priceCents,
            maxQty: MAX_QTY_PER_LINE,
          }}
          disabled={!product.inStock}
          className={cn(ACTION_BTN, "bg-brand text-white hover:bg-brand-deep")}
        />
      </div>

      <div className="flex flex-1 flex-col gap-2 px-3.5 pt-3 pb-4 sm:px-4">
        <h3 className="line-clamp-2 min-h-[2lh] text-[14px] leading-snug font-medium text-ink sm:text-[15px]">
          {/* Stretched link: the whole card opens the product, buttons above stay clickable. */}
          <Link
            href={href}
            className="outline-none after:absolute after:inset-0 after:z-[1]"
          >
            {product.name}
          </Link>
        </h3>
        <p className="mt-auto flex flex-wrap items-baseline gap-x-2 tabular-nums">
          {product.salePriceCents !== null ? (
            <>
              <span className="text-[13px] text-neutral-400 line-through">
                {formatPrice(product.priceCents)}
              </span>
              <span className="text-[16px] font-bold text-brand sm:text-[17px]">
                {formatPrice(product.salePriceCents)}
              </span>
            </>
          ) : (
            <span className="text-[16px] font-bold text-ink sm:text-[17px]">
              {formatPrice(product.priceCents)}
            </span>
          )}
        </p>
      </div>
    </article>
  );
}
