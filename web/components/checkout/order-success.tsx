"use client";

import {
  ArrowRight,
  Banknote,
  CircleCheck,
  PhoneCall,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { formatPrice } from "@/lib/format";

/** The API's order number shape: `VPD-<year>-<6 digits>` (contract, POST /orders). */
const ORDER_RE = /^VPD-\d{4}-\d{6}$/;
/** Digits only (no sign, decimals or exponent); then range-checked in `parseTotal`. */
const TOTAL_RE = /^\d{1,9}$/;
const MAX_TOTAL_CENTS = 100_000_000;

function parseTotal(raw: string | null): number | null {
  if (!raw || !TOTAL_RE.test(raw)) return null;
  const cents = Number(raw);
  return Number.isSafeInteger(cents) && cents <= MAX_TOTAL_CENTS ? cents : null;
}

/**
 * `phone` is the store phone from `getPublicSettings()`, passed by the static page. The order
 * number and total come from the 201 body via the query string (`?nr=…&total=…`), so a reload
 * shows the same page. Both are validated strictly: with a missing or malformed `nr` (opened
 * directly, or a hand-made link) it shows the generic thank-you with neither number nor total.
 */
export function OrderSuccess({ phone }: { phone: string }) {
  const params = useSearchParams();
  const raw = params.get("nr") ?? "";
  const orderNumber = ORDER_RE.test(raw) ? raw : null;
  // No total without a valid order number. A valid number with no total is fine (the 201 body's
  // total can be missing, see `placeOrder`).
  const total = orderNumber ? parseTotal(params.get("total")) : null;

  return (
    <div className="mx-auto grid max-w-[640px] justify-items-center gap-5 rounded-xl bg-white px-6 py-12 text-center shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)] sm:px-12">
      <span className="grid size-20 animate-[cart-pop_.5s_ease-out] place-items-center rounded-full bg-emerald-50">
        <CircleCheck className="size-10 text-emerald-600" aria-hidden />
      </span>
      <div className="grid gap-2">
        <h1 className="text-[clamp(26px,3vw,36px)] leading-tight font-bold tracking-[-0.03em] text-ink">
          Faleminderit! Porosia u pranua.
        </h1>
        {orderNumber && (
          <p className="text-[15px] text-neutral-600">
            Numri i porosisë:{" "}
            <strong className="font-bold text-ink tabular-nums">
              {orderNumber}
            </strong>
          </p>
        )}
        {total !== null && (
          <p className="text-[15px] text-neutral-600">
            Për të paguar në dorëzim:{" "}
            <strong className="font-bold text-ink tabular-nums">
              {formatPrice(total)}
            </strong>
          </p>
        )}
      </div>

      <ol className="grid w-full gap-3 text-left">
        {[
          {
            icon: PhoneCall,
            title: "Ju telefonojmë",
            text: "Do t'ju kontaktojmë në telefon për ta konfirmuar porosinë.",
          },
          {
            icon: Truck,
            title: "E dërgojmë",
            text: "Pas konfirmimit, porosia niset drejt adresës suaj.",
          },
          {
            icon: Banknote,
            title: "Paguani në dorëzim",
            text: "Paguani me para në dorë kur ta merrni porosinë.",
          },
        ].map(({ icon: Icon, title, text }, i) => (
          <li
            key={title}
            className="flex items-start gap-3 rounded-xl bg-surface p-4"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-brand">
              <Icon className="size-[18px]" aria-hidden />
            </span>
            <span className="grid gap-0.5">
              <span className="text-[14.5px] font-semibold text-ink">
                {i + 1}. {title}
              </span>
              <span className="text-[14px] text-neutral-600">{text}</span>
            </span>
          </li>
        ))}
      </ol>

      <p className="text-[14px] text-neutral-500">
        Keni pyetje? Na telefononi në{" "}
        <a
          href={`tel:${phone.replace(/\s/g, "")}`}
          className="font-semibold text-ink underline underline-offset-2 hover:text-brand"
        >
          {phone}
        </a>
        .
      </p>

      <Link
        href="/"
        className="inline-flex h-12 items-center gap-2 rounded-full bg-brand px-7 text-[15px] font-semibold text-white hover:bg-brand-deep"
      >
        Vazhdo blerjen
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}
