"use client";

import { Heart, ImageOff, ShoppingBag, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { MAX_QTY_PER_LINE, useCart } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useWishlist, type WishlistItem } from "@/lib/wishlist-store";

function Row({
  item,
  onNavigate,
}: {
  item: WishlistItem;
  onNavigate: () => void;
}) {
  const remove = useWishlist((s) => s.remove);
  const addToCart = useCart((s) => s.add);
  const href = `/produkti/${item.slug}`;
  const onSale =
    item.salePriceCents !== null && item.salePriceCents < item.priceCents;

  const moveToCart = () => {
    onNavigate(); // close the wishlist; the cart drawer opens with the confirmation
    addToCart(
      {
        productId: item.productId,
        slug: item.slug,
        name: item.name,
        image: item.image,
        unitPriceCents: item.salePriceCents ?? item.priceCents,
        regularPriceCents: item.priceCents,
        maxQty: MAX_QTY_PER_LINE,
      },
      1,
    );
  };

  return (
    <li className="flex gap-3 rounded-xl p-2">
      <Link
        href={href}
        onClick={onNavigate}
        tabIndex={-1}
        aria-hidden
        className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-surface"
      >
        {item.image ? (
          <Image
            src={item.image}
            alt=""
            fill
            sizes="80px"
            unoptimized
            className="object-cover"
          />
        ) : (
          <ImageOff
            className="m-auto size-6 h-full text-black/20"
            aria-hidden
          />
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={href}
            onClick={onNavigate}
            className="line-clamp-2 text-[14px] leading-snug font-semibold text-ink hover:text-brand"
          >
            {item.name}
          </Link>
          <button
            type="button"
            onClick={() => remove(item.productId)}
            aria-label={`Hiq ${item.name} nga lista e dëshirave`}
            className="-mt-1 -mr-1 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-neutral-400 transition-colors hover:bg-black/5 hover:text-brand"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-baseline gap-2 tabular-nums">
            {onSale && (
              <span className="text-[12.5px] text-neutral-400 line-through">
                {formatPrice(item.priceCents)}
              </span>
            )}
            <span
              className={cn(
                "text-[15px] font-bold",
                onSale ? "text-brand" : "text-ink",
              )}
            >
              {formatPrice(item.salePriceCents ?? item.priceCents)}
            </span>
          </p>
          <button
            type="button"
            onClick={moveToCart}
            disabled={!item.inStock}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-brand disabled:cursor-not-allowed disabled:bg-black/10 disabled:text-neutral-500"
          >
            <ShoppingBag className="size-3.5" aria-hidden />
            {item.inStock ? "Në shportë" : "Pa stok"}
          </button>
        </div>
      </div>
    </li>
  );
}

/** Wishlist as a floating drawer from the right (same style as the cart drawer). */
export function WishlistDrawer() {
  const open = useWishlist((s) => s.drawerOpen);
  const setOpen = useWishlist((s) => s.setDrawerOpen);
  const items = useWishlist((s) => s.items);
  const close = () => setOpen(false);
  const heading = useRef<HTMLDivElement>(null);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="right"
        initialFocus={heading}
        className="flex flex-col gap-0 rounded-[24px] bg-white p-0 shadow-[0_24px_60px_-18px_rgba(20,20,20,.34)] data-[side=right]:inset-y-3 data-[side=right]:right-3 data-[side=right]:h-auto data-[side=right]:w-[min(420px,calc(100vw-24px))] data-[side=right]:border-0 data-[side=right]:sm:max-w-[420px]"
      >
        <div
          ref={heading}
          tabIndex={-1}
          className="px-5 pt-5 pb-3 outline-none"
        >
          <SheetTitle className="flex items-center gap-2 text-[17px] font-bold">
            <Heart className="size-5 fill-brand text-brand" aria-hidden />
            Lista e dëshirave
          </SheetTitle>
          <p className="mt-1 text-[13px] text-neutral-500">
            {items.length === 0
              ? "Nuk keni ruajtur asnjë produkt."
              : items.length === 1
                ? "1 produkt i ruajtur"
                : `${items.length} produkte të ruajtura`}
          </p>
        </div>

        {items.length > 0 ? (
          <ul className="grid flex-1 content-start gap-1 overflow-y-auto px-3 pb-3">
            {items.map((item) => (
              <Row key={item.productId} item={item} onNavigate={close} />
            ))}
          </ul>
        ) : (
          <div className="grid flex-1 place-content-center justify-items-center gap-3 p-8 text-center">
            <span className="grid size-16 place-items-center rounded-full bg-surface">
              <Heart className="size-7 text-neutral-400" aria-hidden />
            </span>
            <p className="max-w-[30ch] text-[14px] text-neutral-500">
              Klikoni zemrën te një produkt për ta ruajtur këtu dhe për ta
              gjetur më vonë.
            </p>
            <button
              type="button"
              onClick={close}
              className="mt-2 h-11 cursor-pointer rounded-full bg-ink px-6 text-[14px] font-semibold text-white hover:bg-brand"
            >
              Vazhdo blerjen
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
