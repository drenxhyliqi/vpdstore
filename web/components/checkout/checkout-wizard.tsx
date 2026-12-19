"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Loader2,
  MapPin,
  PencilLine,
  PhoneCall,
  ShoppingBag,
  UserRound,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { QuoteNotices } from "@/components/cart/quote-notices";
import { useCartTotals } from "@/components/cart/use-cart-totals";
import { useStoreSettings } from "@/components/layout/store-settings";
import {
  type CartItem,
  purchasableItems,
  useCart,
  useCartHydrated,
} from "@/lib/cart-store";
import {
  CHECKOUT_STEPS,
  type CheckoutValues,
  checkoutSchemaFor,
  emptyCheckout,
  OrderError,
  placeOrder,
} from "@/lib/checkout";
import { TwoColumnSkeleton } from "@/components/skeletons/skeleton";
import { formatPrice } from "@/lib/format";
import { useCartQuote } from "@/lib/use-cart-quote";

import { CONTROL, describe, Field } from "./field";
import { OrderSummary, OrderSummaryMobile } from "./order-summary";
import { StepIndicator } from "./step-indicator";

const CARD =
  "rounded-xl bg-white shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)]";
/** Draft survives a reload or a quick trip back to the cart; session only, cleared after ordering. */
const DRAFT_KEY = "vpd-checkout-draft";
const LAST = CHECKOUT_STEPS.length - 1;

function readDraft(): CheckoutValues {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw
      ? {
          ...emptyCheckout,
          ...(JSON.parse(raw) as Partial<CheckoutValues>),
          vpd_hp_7: "",
        }
      : emptyCheckout;
  } catch {
    return emptyCheckout;
  }
}

/** `phone` is the store phone from `getPublicSettings()`, passed by the static checkout page. */
export function CheckoutWizard({ phone }: { phone: string }) {
  const hydrated = useCartHydrated();
  const items = useCart((s) => s.items);
  const clearCart = useCart((s) => s.clear);
  const quoteStatus = useCart((s) => s.quote.status);
  const { deliveryCities } = useStoreSettings();
  const { totalCents } = useCartTotals(items);
  const requote = useCartQuote();
  const router = useRouter();
  const reduceMotion = useReducedMotion();

  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [placed, setPlaced] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Blocks a second submit before React re-renders the disabled button (same key either way).
  const submitting = useRef(false);
  const blocked = items.some((i) => i.unavailable);

  const resolver = useMemo(
    () => zodResolver(checkoutSchemaFor(deliveryCities)),
    [deliveryCities],
  );
  const form = useForm<CheckoutValues>({
    resolver,
    defaultValues: emptyCheckout,
    mode: "onTouched",
  });
  const {
    register,
    handleSubmit,
    trigger,
    getValues,
    reset,
    setError,
    watch,
    formState,
  } = form;
  const { errors, isSubmitting } = formState;

  // Restore the draft after mount (sessionStorage is browser-only), then keep it updated.
  useEffect(() => {
    reset(readDraft());
    const sub = watch((v) => {
      const draft = { ...v, vpd_hp_7: undefined }; // never keep the honeypot
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    });
    return () => sub.unsubscribe();
  }, [reset, watch]);

  // One quote when checkout opens (after the saved cart is loaded); `go` asks again on review.
  useEffect(() => {
    if (hydrated) void requote();
  }, [hydrated, requote]);

  const go = (next: number) => {
    setDirection(next > step ? 1 : -1);
    setStep(next);
    setSubmitError(null);
    // Fresh server prices and stock right before "Konfirmo".
    if (next === LAST && next !== step) void requote();
    // Move focus to the new step's heading and bring the top of the wizard into view.
    requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.closest("section")?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    });
  };

  const next = async () => {
    const ok = await trigger([...CHECKOUT_STEPS[step].fields], {
      shouldFocus: true,
    });
    if (ok) go(step + 1);
  };

  const onSubmit = handleSubmit(async (values) => {
    if (submitting.current || blocked) return;
    submitting.current = true;
    setSubmitError(null);
    try {
      const order = await placeOrder(values, purchasableItems(items));
      setPlaced(true);
      sessionStorage.removeItem(DRAFT_KEY);
      const qs = new URLSearchParams({ nr: order.orderNumber });
      if (order.totalCents !== null) qs.set("total", String(order.totalCents));
      router.replace(`/porosia/sukses?${qs.toString()}`);
      clearCart();
    } catch (e) {
      // The form keeps its values and placeOrder keeps the same Idempotency-Key, so pressing
      // "Konfirmo" again is safe. Nothing here retries on its own.
      if (!(e instanceof OrderError)) {
        setSubmitError("Diçka shkoi keq. Provoni përsëri.");
      } else if (e.kind === "invalid") {
        const fields = Object.entries(e.fields) as [keyof CheckoutValues, string][];
        const first = CHECKOUT_STEPS.findIndex((st) =>
          fields.some(([f]) => (st.fields as readonly string[]).includes(f)),
        );
        if (first >= 0 && first !== step) go(first);
        for (const [field, message] of fields) {
          setError(field, { type: "server", message });
        }
        setSubmitError(e.message);
      } else {
        setSubmitError(withProductNames(e, items));
        // Stock changed: fetch the server's view so the summary shows the affected lines.
        if (e.kind === "cart_changed") void requote();
      }
    } finally {
      submitting.current = false;
    }
  });

  if (!hydrated) {
    return <TwoColumnSkeleton />;
  }

  // Empty cart (but not the moment after ordering, while we navigate to the thank-you page).
  if (items.length === 0 && !placed) {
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
          Shtoni produkte në shportë për të vazhduar me porosinë.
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

  const v = getValues();
  const slide = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, x: 28 * direction },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: -28 * direction },
      };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8">
      <div className="grid min-w-0 gap-4">
        <OrderSummaryMobile items={items} />
        <QuoteNotices />

        <section
          aria-labelledby="checkout-step-title"
          className={`${CARD} scroll-mt-40 overflow-hidden`}
        >
          <div className="border-b border-black/[.06] px-5 py-4 sm:px-7 sm:py-5">
            <StepIndicator current={step} onGo={go} />
          </div>

          <form
            onSubmit={onSubmit}
            noValidate
            className="px-5 py-6 sm:px-7 sm:py-7"
          >
            {/* Honeypot: off-screen, not focusable, no label or name that autofill could match.
                Sent to the API as `website`. */}
            <div
              aria-hidden
              className="absolute -left-[9999px] h-0 w-0 overflow-hidden"
            >
              <input
                id="vpd_hp_7"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                data-1p-ignore
                data-lpignore="true"
                {...register("vpd_hp_7")}
              />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                {...slide}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="grid gap-5"
              >
                <div className="grid gap-1">
                  <p className="text-[13px] font-semibold text-brand">
                    Hapi {step + 1} nga {CHECKOUT_STEPS.length}
                  </p>
                  <h2
                    ref={headingRef}
                    tabIndex={-1}
                    id="checkout-step-title"
                    className="text-[22px] font-bold tracking-[-0.02em] text-ink outline-none sm:text-[24px]"
                  >
                    {step === 0 && "Kush e merr porosinë?"}
                    {step === 1 && "Ku ta dërgojmë?"}
                    {step === 2 && "Kontrolloni dhe konfirmoni"}
                  </h2>
                  <p className="text-[14.5px] text-neutral-500">
                    {step === 0 &&
                      "Nuk keni nevojë për llogari. Ju telefonojmë në këtë numër për ta konfirmuar porosinë."}
                    {step === 1 &&
                      "Dërgojmë në tërë Kosovën. Shkruani adresën sa më saktë."}
                    {step === 2 &&
                      "Shikoni edhe një herë të dhënat. Pagesa bëhet në dorëzim."}
                  </p>
                </div>

                {step === 0 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      id="fullName"
                      label="Emri dhe mbiemri"
                      error={errors.fullName?.message}
                      className="sm:col-span-2"
                    >
                      <input
                        type="text"
                        autoComplete="name"
                        placeholder="p.sh. Arben Krasniqi"
                        className={`${CONTROL} h-12`}
                        {...describe("fullName", errors.fullName?.message)}
                        {...register("fullName")}
                      />
                    </Field>
                    <Field
                      id="phone"
                      label="Numri i telefonit"
                      hint="Ju telefonojmë për konfirmim."
                      error={errors.phone?.message}
                    >
                      <input
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="044 123 456"
                        className={`${CONTROL} h-12`}
                        {...describe("phone", errors.phone?.message, true)}
                        {...register("phone")}
                      />
                    </Field>
                    <Field
                      id="email"
                      label="Email"
                      optional
                      hint="Për të marrë konfirmimin me email."
                      error={errors.email?.message}
                    >
                      <input
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        placeholder="emri@shembull.com"
                        className={`${CONTROL} h-12`}
                        {...describe("email", errors.email?.message, true)}
                        {...register("email")}
                      />
                    </Field>
                  </div>
                )}

                {step === 1 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      id="city"
                      label="Qyteti"
                      error={errors.city?.message}
                    >
                      <select
                        autoComplete="address-level2"
                        className={`${CONTROL} h-12 cursor-pointer appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%2216%22 fill=%22none%22 stroke=%22%231A1A1A%22 stroke-width=%222%22><path d=%22m4 6 4 4 4-4%22/></svg>')] bg-[position:right_14px_center] bg-no-repeat pr-10`}
                        {...describe("city", errors.city?.message)}
                        {...register("city")}
                      >
                        <option value="" disabled>
                          Zgjidhni qytetin
                        </option>
                        {deliveryCities.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field
                      id="address"
                      label="Adresa"
                      error={errors.address?.message}
                      className="sm:col-span-2"
                    >
                      <input
                        type="text"
                        autoComplete="street-address"
                        placeholder="Rruga, numri i shtëpisë ose fshati"
                        className={`${CONTROL} h-12`}
                        {...describe("address", errors.address?.message)}
                        {...register("address")}
                      />
                    </Field>
                    <Field
                      id="note"
                      label="Shënim për dërgesën"
                      optional
                      error={errors.note?.message}
                      className="sm:col-span-2"
                    >
                      <textarea
                        rows={3}
                        placeholder="p.sh. Telefononi para se të vini, kati i dytë."
                        className={`${CONTROL} resize-none py-3`}
                        {...describe("note", errors.note?.message)}
                        {...register("note")}
                      />
                    </Field>
                  </div>
                )}

                {step === 2 && (
                  <div className="grid gap-3">
                    <ReviewBlock
                      icon={<UserRound className="size-[18px]" aria-hidden />}
                      title="Të dhënat"
                      onEdit={() => go(0)}
                    >
                      <p className="font-semibold text-ink">{v.fullName}</p>
                      <p>{v.phone}</p>
                      {v.email && <p>{v.email}</p>}
                    </ReviewBlock>
                    <ReviewBlock
                      icon={<MapPin className="size-[18px]" aria-hidden />}
                      title="Adresa e dërgesës"
                      onEdit={() => go(1)}
                    >
                      <p className="font-semibold text-ink">
                        {v.address}, {v.city}
                      </p>
                      {v.note && <p className="italic">“{v.note}”</p>}
                    </ReviewBlock>
                    <div className="grid gap-2 rounded-xl bg-brand/[.06] p-4 text-[14px] text-ink">
                      <p className="flex items-center gap-2 font-semibold">
                        <Banknote
                          className="size-[18px] shrink-0 text-brand"
                          aria-hidden
                        />
                        Pagesa në dorëzim: {formatPrice(totalCents)}
                      </p>
                      <p className="flex items-center gap-2 text-neutral-600">
                        <PhoneCall
                          className="size-[18px] shrink-0 text-brand"
                          aria-hidden
                        />
                        Ju telefonojmë në {v.phone} për ta konfirmuar porosinë.
                      </p>
                    </div>
                    <p className="text-[12.5px] text-neutral-500">
                      Duke konfirmuar, pranoni{" "}
                      <Link
                        href="/kushtet"
                        className="underline underline-offset-2 hover:text-brand"
                      >
                        kushtet e blerjes
                      </Link>
                      . Çmimet dhe stoku kontrollohen përfundimisht kur dërgoni
                      porosinë.
                    </p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            {submitError && (
              <div
                role="alert"
                className="mt-5 rounded-xl bg-brand/[.08] p-4 text-[14px] font-medium text-brand-deep"
              >
                {submitError}{" "}
                <a
                  href={`tel:${phone.replace(/\s/g, "")}`}
                  className="font-semibold underline underline-offset-2"
                >
                  {phone}
                </a>
              </div>
            )}

            <div className="mt-7 flex flex-col-reverse gap-3 border-t border-black/[.06] pt-5 sm:flex-row sm:items-center sm:justify-between">
              {step === 0 ? (
                <Link
                  href="/shporta"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-semibold text-neutral-600 hover:text-ink sm:justify-start sm:px-0"
                >
                  <ArrowLeft className="size-4" aria-hidden />
                  Kthehu te shporta
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => go(step - 1)}
                  disabled={isSubmitting}
                  className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-[15px] font-semibold text-neutral-600 hover:text-ink disabled:opacity-50 sm:justify-start sm:px-0"
                >
                  <ArrowLeft className="size-4" aria-hidden />
                  Kthehu
                </button>
              )}

              {step < LAST ? (
                <button
                  type="button"
                  onClick={next}
                  className="inline-flex h-13 cursor-pointer items-center justify-center gap-2 rounded-full bg-ink px-8 py-3.5 text-[16px] font-semibold text-white transition-colors hover:bg-brand"
                >
                  Vazhdo
                  <ArrowRight className="size-4" aria-hidden />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={
                    isSubmitting || blocked || quoteStatus === "loading"
                  }
                  className="inline-flex h-13 cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-8 py-3.5 text-[16px] font-semibold text-white transition-colors hover:bg-brand-deep disabled:cursor-wait disabled:opacity-80"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Duke dërguar…
                    </>
                  ) : (
                    <>Konfirmo porosinë · {formatPrice(totalCents)}</>
                  )}
                </button>
              )}
            </div>
          </form>
        </section>
      </div>

      <aside
        aria-label="Përmbledhja e porosisë"
        className={`${CARD} hidden p-6 lg:sticky lg:top-40 lg:block`}
      >
        <OrderSummary items={items} />
      </aside>
    </div>
  );
}

/** For stock/price errors, names the cart lines the server pointed at (`extra.product_ids`). */
function withProductNames(e: OrderError, items: CartItem[]): string {
  const names = items
    .filter((i) => e.productIds.includes(i.productId))
    .map((i) => i.name);
  return names.length > 0 ? `${e.message} Produktet: ${names.join(", ")}.` : e.message;
}

function ReviewBlock({
  icon,
  title,
  onEdit,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3 rounded-xl border border-black/[.08] p-4">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-ink">
        {icon}
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5 text-[14.5px] text-neutral-600">
        <p className="text-[12.5px] font-semibold tracking-[0.04em] text-neutral-400 uppercase">
          {title}
        </p>
        <div className="grid gap-0.5 break-words">{children}</div>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="flex h-8 shrink-0 cursor-pointer items-center gap-1 self-start rounded-full px-2.5 text-[13px] font-semibold text-ink hover:bg-black/5 hover:text-brand"
      >
        <PencilLine className="size-3.5" aria-hidden />
        Ndrysho
      </button>
    </div>
  );
}
