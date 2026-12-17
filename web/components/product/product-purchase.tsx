"use client";

import { Check, ImageOff, Minus, Plus, ShoppingBag, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";

import { WishlistButton } from "@/components/wishlist/wishlist-button";
import { useCart } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";
import { stockLabel } from "@/lib/products";
import { cn } from "@/lib/utils";

type Props = {
  productId: number;
  slug: string;
  name: string;
  /** Main photo, or null when the product has none. */
  image: string | null;
  priceCents: number;
  salePriceCents: number | null;
  stock: number;
};

const MAX_QTY = 10;

function Price({
  priceCents,
  salePriceCents,
  size,
}: Pick<Props, "priceCents" | "salePriceCents"> & { size: "lg" | "sm" }) {
  const big = size === "lg" ? "text-[30px] sm:text-[34px]" : "text-[18px]";
  const old = size === "lg" ? "text-[18px]" : "text-[13px]";
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
      {salePriceCents !== null ? (
        <>
          <span className={cn(old, "text-neutral-400 line-through")}>
            {formatPrice(priceCents)}
          </span>
          <span className={cn(big, "font-bold tracking-[-0.02em] text-brand")}>
            {formatPrice(salePriceCents)}
          </span>
        </>
      ) : (
        <span className={cn(big, "font-bold tracking-[-0.02em] text-ink")}>
          {formatPrice(priceCents)}
        </span>
      )}
    </p>
  );
}

function Stock({ stock, compact }: { stock: number; compact?: boolean }) {
  const ok = stock > 0;
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 font-semibold",
        compact ? "text-[13px]" : "text-[15px]",
        ok ? "text-ink" : "text-neutral-500",
      )}
    >
      {ok ? (
        <Check className="size-[18px] text-emerald-600" aria-hidden />
      ) : (
        <X className="size-[18px]" aria-hidden />
      )}
      {stockLabel(stock)}
    </p>
  );
}

function QtyStepper({
  qty,
  setQty,
  max,
  small,
}: {
  qty: number;
  setQty: (n: number) => void;
  max: number;
  small?: boolean;
}) {
  const btn =
    "grid h-full w-10 cursor-pointer place-items-center rounded-full transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35";
  return (
    <div
      className={cn(
        "inline-flex items-center rounded-full bg-surface p-1",
        small ? "h-11" : "h-12",
      )}
      role="group"
      aria-label="Sasia"
    >
      <button
        type="button"
        className={btn}
        onClick={() => setQty(qty - 1)}
        disabled={qty <= 1}
        aria-label="Ul sasinë"
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <output
        className="w-8 text-center text-[15px] font-semibold tabular-nums"
        aria-live="polite"
      >
        {qty}
      </output>
      <button
        type="button"
        className={btn}
        onClick={() => setQty(qty + 1)}
        disabled={qty >= max}
        aria-label="Rrit sasinë"
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/**
 * Buy box (qty, add to cart, buy now, wishlist) plus a sticky order bar that slides up once the
 * buy box has scrolled out of view. Cart and wishlist actions are wired up in Phase 3.
 */
export function ProductPurchase(props: Props) {
  const { name, image, stock } = props;
  const inStock = stock > 0;
  const max = Math.max(1, Math.min(stock, MAX_QTY));
  const [qty, setQtyRaw] = useState(1);
  const setQty = (n: number) => setQtyRaw(Math.min(max, Math.max(1, n)));
  const box = useRef<HTMLDivElement>(null);
  const [showBar, setShowBar] = useState(false);
  const [mounted, setMounted] = useState(false);
  const add = useCart((st) => st.add);
  const router = useRouter();
  const cartProduct = {
    productId: props.productId,
    slug: props.slug,
    name,
    image,
    unitPriceCents: props.salePriceCents ?? props.priceCents,
    regularPriceCents: props.priceCents,
    maxQty: max,
  };
  const wishItem = {
    productId: props.productId,
    slug: props.slug,
    name,
    image,
    priceCents: props.priceCents,
    salePriceCents: props.salePriceCents,
    inStock,
  };
  const addToCart = () => add(cartProduct, qty);
  // "Bli tani": add and go straight to the cart (checkout page follows in this phase).
  const buyNow = () => {
    add(cartProduct, qty);
    useCart.getState().setDrawerOpen(false);
    router.push("/shporta");
  };

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Show the bar once the buy box has scrolled up past the top; it then stays until the end of the page.
    const io = new IntersectionObserver(([e]) =>
      setShowBar(!e.isIntersecting && e.boundingClientRect.top < 0),
    );
    io.observe(el);
    // Room at the bottom of the page so the bar never covers the end of the footer.
    const prev = document.body.style.paddingBottom;
    document.body.style.paddingBottom = "88px";
    return () => {
      io.disconnect();
      document.body.style.paddingBottom = prev;
    };
  }, []);

  const cartBtn =
    "inline-flex items-center justify-center gap-2 rounded-full bg-brand px-6 font-semibold text-white transition-colors hover:bg-brand-deep disabled:cursor-not-allowed disabled:bg-black/10 disabled:text-neutral-500 cursor-pointer";
  const buyBtn =
    "inline-flex items-center justify-center rounded-full bg-ink px-6 font-semibold text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:bg-black/10 disabled:text-neutral-500 cursor-pointer";

  return (
    <>
      <div ref={box} className="grid gap-5">
        <Price
          priceCents={props.priceCents}
          salePriceCents={props.salePriceCents}
          size="lg"
        />
        <Stock stock={stock} />
        <div className="flex flex-wrap items-center gap-3">
          <QtyStepper qty={qty} setQty={setQty} max={max} />
          <button
            type="button"
            disabled={!inStock}
            onClick={addToCart}
            className={cn(
              cartBtn,
              "h-12 min-w-[180px] flex-1 text-[15px] whitespace-nowrap sm:flex-none",
            )}
          >
            <ShoppingBag className="size-[18px]" aria-hidden />
            Shto në shportë
          </button>
          <button
            type="button"
            disabled={!inStock}
            onClick={buyNow}
            className={cn(
              buyBtn,
              "h-12 w-full text-[15px] whitespace-nowrap sm:w-auto",
            )}
          >
            Bli tani
          </button>
        </div>
        <WishlistButton
          item={wishItem}
          variant="text"
          className="inline-flex w-fit cursor-pointer items-center gap-2 text-[15px] font-semibold text-ink transition-colors hover:text-brand"
        />
      </div>

      {/* Sticky order bar, portalled to <body> so no ancestor (e.g. the sticky info column) can trap it
          below later content. Same floating-card style and 5% gutters as the header. */}
      {mounted &&
        createPortal(
          <div
            aria-hidden={!showBar}
            inert={!showBar}
            className={cn(
              "fixed inset-x-0 bottom-0 z-40 px-3 pb-3 transition-[translate,opacity] duration-500 ease-[cubic-bezier(.16,1,.3,1)] sm:px-[5%]",
              showBar
                ? "translate-y-0 opacity-100"
                : "pointer-events-none translate-y-full opacity-0",
            )}
          >
            <div className="flex items-center gap-3 rounded-xl bg-white/90 p-2.5 shadow-[0_-12px_40px_-24px_rgba(20,20,20,.45),inset_0_0_0_1px_rgba(26,26,26,.06)] backdrop-blur-xl backdrop-saturate-150 sm:gap-5 sm:px-4">
              <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-surface sm:size-14">
                {image ? (
                  <Image
                    src={image}
                    alt=""
                    fill
                    sizes="56px"
                    className="object-cover"
                  />
                ) : (
                  <ImageOff
                    className="m-auto size-5 h-full text-black/20"
                    aria-hidden
                  />
                )}
              </div>
              <p className="hidden min-w-0 flex-1 truncate text-[15px] font-medium text-ink md:block">
                {name}
              </p>
              <div className="min-w-0 flex-1 md:flex-none">
                <Price
                  priceCents={props.priceCents}
                  salePriceCents={props.salePriceCents}
                  size="sm"
                />
              </div>
              <div className="hidden xl:block">
                <Stock stock={stock} compact />
              </div>
              <div className="hidden lg:block">
                <QtyStepper qty={qty} setQty={setQty} max={max} small />
              </div>
              <button
                type="button"
                disabled={!inStock}
                onClick={addToCart}
                className={cn(cartBtn, "h-11 px-4 text-[14px] sm:px-6")}
                aria-label="Shto në shportë"
              >
                <ShoppingBag className="size-[18px]" aria-hidden />
                <span className="max-sm:hidden">Shto në shportë</span>
              </button>
              <button
                type="button"
                disabled={!inStock}
                onClick={buyNow}
                className={cn(buyBtn, "hidden h-11 text-[14px] sm:inline-flex")}
              >
                Bli tani
              </button>
              <WishlistButton
                item={wishItem}
                className="hidden size-11 shrink-0 cursor-pointer place-items-center rounded-full transition-colors hover:bg-black/5 hover:text-brand sm:grid"
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
