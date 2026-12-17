"use client";

import { ImageOff, Trash2 } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { type CartItem, useCart } from "@/lib/cart-store";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

import { QtyStepper } from "./qty-stepper";

export function CartLine({
  item,
  compact,
  highlight,
  onNavigate,
}: {
  item: CartItem;
  compact?: boolean;
  highlight?: boolean;
  onNavigate?: () => void;
}) {
  const setQty = useCart((s) => s.setQty);
  const remove = useCart((s) => s.remove);
  const onSale = item.unitPriceCents < item.regularPriceCents;
  // Marked by the last quote: not counted in totals, must be removed before checkout.
  const unavailable = item.unavailable === true;
  const href = `/produkti/${item.slug}`;

  return (
    <li
      className={cn(
        "flex gap-3 rounded-xl p-2 transition-colors sm:gap-4",
        highlight && "bg-brand/[.06]",
      )}
    >
      <Link
        href={href}
        onClick={onNavigate}
        className={cn(
          "relative shrink-0 overflow-hidden rounded-lg bg-surface",
          compact ? "size-20" : "size-24 sm:size-28",
          unavailable && "opacity-50",
        )}
        tabIndex={-1}
        aria-hidden
      >
        {item.image ? (
          <Image
            src={item.image}
            alt=""
            fill
            sizes="112px"
            className="object-cover"
          />
        ) : (
          <ImageOff
            className="m-auto size-6 h-full text-black/20"
            aria-hidden
          />
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={href}
            onClick={onNavigate}
            className={cn(
              "line-clamp-2 text-[14px] leading-snug font-semibold hover:text-brand sm:text-[15px]",
              unavailable ? "text-neutral-500" : "text-ink",
            )}
          >
            {item.name}
          </Link>
          <button
            type="button"
            onClick={() => remove(item.productId)}
            aria-label={`Hiq ${item.name} nga shporta`}
            className="-mt-1 -mr-1 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-neutral-400 transition-colors hover:bg-black/5 hover:text-brand"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
        {unavailable ? (
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-[13px] text-neutral-500">
              <span className="rounded-md bg-neutral-500 px-2 py-1 text-[12px] leading-none font-semibold text-white">
                E shitur
              </span>
              Nuk mund të porositet më.
            </p>
            <button
              type="button"
              onClick={() => remove(item.productId)}
              className="cursor-pointer text-[13.5px] font-semibold text-brand underline-offset-4 hover:underline"
            >
              Hiqe nga shporta
            </button>
          </div>
        ) : (
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
            <QtyStepper
              qty={item.qty}
              max={item.maxQty}
              onChange={(q) => setQty(item.productId, q)}
              size="sm"
              label={`Sasia e ${item.name}`}
            />
            <p className="flex items-baseline gap-2 tabular-nums">
              {onSale && (
                <span className="text-[12.5px] text-neutral-400 line-through">
                  {formatPrice(item.regularPriceCents * item.qty)}
                </span>
              )}
              <span
                className={cn(
                  "text-[15px] font-bold",
                  onSale ? "text-brand" : "text-ink",
                )}
              >
                {formatPrice(item.unitPriceCents * item.qty)}
              </span>
            </p>
          </div>
        )}
      </div>
    </li>
  );
}
