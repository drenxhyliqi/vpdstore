"use client";

import { ArrowRight, Banknote, PhoneCall, ShoppingBag } from "lucide-react";
import Link from "next/link";

import {
  cartCount,
  cartSubtotal,
  deliveryFor,
  useCart,
  useCartHydrated,
} from "@/lib/cart-store";
import { TwoColumnSkeleton } from "@/components/skeletons/skeleton";
import { formatPrice } from "@/lib/format";

import { CartLine } from "./cart-line";
import { FreeDelivery } from "./free-delivery";

const CARD =
  "rounded-xl bg-white shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)]";

export function CartView() {
  const hydrated = useCartHydrated();
  const items = useCart((s) => s.items);
  const clear = useCart((s) => s.clear);

  if (!hydrated) {
    return <TwoColumnSkeleton />;
  }

  if (items.length === 0) {
    return (
      <div
        className={`${CARD} grid justify-items-center gap-4 px-6 py-16 text-center`}
      >
        <span className="grid size-20 place-items-center rounded-full bg-surface">
          <ShoppingBag className="size-8 text-neutral-400" aria-hidden />
        </span>
        <h2 className="text-[20px] font-bold text-ink">
          Shporta juaj është bosh
        </h2>
        <p className="max-w-[40ch] text-[15px] text-neutral-500">
          Shikoni ofertat dhe produktet më të reja, dhe shtojini në shportë me
          një klik.
        </p>
        <Link
          href="/"
          className="mt-2 inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-semibold text-white hover:bg-brand-deep"
        >
          Fillo blerjen
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    );
  }

  const subtotal = cartSubtotal(items);
  const { feeCents } = deliveryFor(subtotal);
  const count = cartCount(items);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8">
      <section
        aria-label="Produktet në shportë"
        className={`${CARD} p-3 sm:p-4`}
      >
        <div className="flex items-center justify-between px-2 pt-1 pb-3">
          <p className="text-[14px] text-neutral-500">
            {count === 1 ? "1 produkt" : `${count} produkte`}
          </p>
          <button
            type="button"
            onClick={clear}
            className="cursor-pointer text-[13.5px] font-semibold text-neutral-500 underline-offset-4 hover:text-brand hover:underline"
          >
            Zbraz shportën
          </button>
        </div>
        <ul className="grid divide-y divide-black/[.06]">
          {items.map((item) => (
            <CartLine key={item.productId} item={item} />
          ))}
        </ul>
      </section>

      <aside
        aria-label="Përmbledhja e porosisë"
        className={`${CARD} grid gap-5 p-5 sm:p-6 lg:sticky lg:top-40`}
      >
        <h2 className="text-[18px] font-bold text-ink">Përmbledhja</h2>
        <FreeDelivery subtotalCents={subtotal} />
        <dl className="grid gap-3 text-[15px]">
          <div className="flex justify-between">
            <dt className="text-neutral-600">Nëntotali</dt>
            <dd className="font-semibold tabular-nums">
              {formatPrice(subtotal)}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-neutral-600">Dërgesa</dt>
            <dd className="font-semibold tabular-nums">
              {feeCents === 0 ? (
                <span className="text-emerald-700">Falas</span>
              ) : (
                formatPrice(feeCents)
              )}
            </dd>
          </div>
          <div className="flex items-baseline justify-between border-t border-black/[.08] pt-3">
            <dt className="font-semibold text-ink">Totali</dt>
            <dd className="text-[24px] font-bold tabular-nums">
              {formatPrice(subtotal + feeCents)}
            </dd>
          </div>
        </dl>
        <Link
          href="/porosia"
          className="inline-flex h-13 items-center justify-center gap-2 rounded-full bg-brand py-3.5 text-[16px] font-semibold text-white transition-colors hover:bg-brand-deep"
        >
          Vazhdo me porosinë
          <ArrowRight className="size-4" aria-hidden />
        </Link>
        <div className="grid gap-2 rounded-lg bg-surface p-4 text-[13.5px] text-neutral-600">
          <p className="flex items-center gap-2">
            <Banknote className="size-4 shrink-0 text-brand" aria-hidden />
            Pagesa bëhet në dorëzim, me para në dorë.
          </p>
          <p className="flex items-center gap-2">
            <PhoneCall className="size-4 shrink-0 text-brand" aria-hidden />
            Ju telefonojmë për ta konfirmuar porosinë.
          </p>
        </div>
        <p className="text-[12px] text-neutral-400">
          Çmimet dhe stoku konfirmohen përfundimisht kur dërgoni porosinë.
        </p>
      </aside>
    </div>
  );
}
