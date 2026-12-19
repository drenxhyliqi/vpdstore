import { z } from "zod";

import { errorFromResponse } from "@/lib/api/errors";
import type { CartItem } from "@/lib/cart-store";

/** Strip spaces, dashes, dots and brackets so "044 123-456" and "+383 44 123 456" compare equal. */
const digitsOnly = (v: string) => v.replace(/[\s\-.()/]/g, "");

/**
 * Kosovo mobile (043–049) or landline (02x/03x), prefixed `0`, `+383` or `00383`. Must stay the
 * same rule as `_PHONE_RE` in `api/app/schemas/order.py` (contract: POST /orders, 422).
 */
export const PHONE_RE = /^(?:\+383|00383|0)(?:4[3-9]\d{6}|[23]\d{7})$/;

export const contactSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Shkruani emrin dhe mbiemrin.")
    .max(120, "Emri është shumë i gjatë.")
    .regex(/\S+\s+\S+/, "Shkruani edhe mbiemrin."),
  phone: z
    .string()
    .trim()
    .min(1, "Shkruani numrin e telefonit.")
    .refine(
      (v) => PHONE_RE.test(digitsOnly(v)),
      "Numri nuk duket i saktë, p.sh. 044 123 456.",
    ),
  email: z.union([
    z.literal(""),
    z.string().trim().email("Email-i nuk duket i saktë."),
  ]),
});

/** `cities` is `delivery_cities` from `GET /settings/public`; the API validates the same list. */
const deliverySchemaFor = (cities: readonly string[]) =>
  z.object({
    city: z.string().refine((v) => cities.includes(v), "Zgjidhni qytetin."),
    address: z
      .string()
      .trim()
      .min(5, "Shkruani adresën: rrugën, numrin ose fshatin.")
      .max(250, "Adresa është shumë e gjatë."),
    note: z.string().trim().max(500, "Shënimi është shumë i gjatë."),
  });

export const checkoutSchemaFor = (cities: readonly string[]) =>
  contactSchema.extend(deliverySchemaFor(cities).shape).extend({
    /**
     * Honeypot: hidden from people, bots fill it. The server never creates an order when it's set.
     * The form key (and so the DOM name/id) is deliberately meaningless, so browser autofill and
     * password managers, which fill fields named "website"/"url", leave it empty. It is sent to the
     * API as `website` (contract key) in `placeOrder`.
     */
    vpd_hp_7: z.string(),
  });

export type CheckoutValues = z.infer<ReturnType<typeof checkoutSchemaFor>>;

export const emptyCheckout: CheckoutValues = {
  fullName: "",
  phone: "",
  email: "",
  city: "",
  address: "",
  note: "",
  vpd_hp_7: "",
};

export const CHECKOUT_STEPS = [
  { id: "contact", label: "Të dhënat", fields: ["fullName", "phone", "email"] },
  { id: "delivery", label: "Adresa", fields: ["city", "address", "note"] },
  { id: "review", label: "Konfirmimi", fields: [] },
] as const satisfies readonly {
  id: string;
  label: string;
  fields: readonly (keyof CheckoutValues)[];
}[];

/** `totalCents` is the server's total from the 201 body (null if it was missing). */
export type PlacedOrder = { orderNumber: string; totalCents: number | null };

/**
 * Why an order failed, for the wizard. `unknown_outcome` means the order may or may not exist
 * (network error, timeout, 5xx, unreadable 201): the customer may press "Konfirmo" again, which is
 * safe because the same `Idempotency-Key` is sent while the cart is unchanged.
 */
export type OrderErrorKind =
  | "unknown_outcome"
  | "cart_changed"
  | "idempotency_conflict"
  | "rate_limited"
  | "invalid"
  | "unavailable"
  | "failed";

/** Form fields the API can reject (422 `loc[1]`), with the message shown under each. */
export type OrderFieldErrors = Partial<Record<keyof CheckoutValues, string>>;

export class OrderError extends Error {
  readonly kind: OrderErrorKind;
  /** `out_of_stock` / `price_changed`: the cart lines the server named (`extra.product_ids`). */
  readonly productIds: number[];
  /** 422: the fields the server rejected. */
  readonly fields: OrderFieldErrors;

  constructor(
    message: string,
    kind: OrderErrorKind,
    productIds: number[] = [],
    fields: OrderFieldErrors = {},
  ) {
    super(message);
    this.name = "OrderError";
    this.kind = kind;
    this.productIds = productIds;
    this.fields = fields;
  }
}

const ORDER_MESSAGES = {
  unknown_outcome:
    "Nuk jemi të sigurt nëse porosia juaj u regjistrua. Mos e bëni porosinë nga e para: shtypni sërish «Konfirmo porosinë» (porosia nuk regjistrohet dy herë) ose na telefononi:",
  cart_changed:
    "Disa produkte nuk janë më në stok në sasinë e kërkuar. E përditësuam porosinë; kontrollojeni dhe konfirmoni përsëri.",
  idempotency_conflict:
    "Ka shumë gjasa që porosia juaj të jetë regjistruar tashmë. Mos e dërgoni përsëri. Na telefononi për ta konfirmuar:",
  rate_limited: "Shumë tentime. Provoni përsëri pas një minute.",
  invalid:
    "Disa të dhëna nuk u pranuan. Kontrolloni fushat e shënuara dhe provoni përsëri.",
  unavailable: "Porositë online nuk janë aktive ende. Na telefononi për të porositur.",
  failed:
    "Porosia nuk u dërgua. Kontrolloni internetin dhe provoni përsëri, ose na telefononi.",
} as const satisfies Record<OrderErrorKind, string>;

/** 422 `loc[1]` (API field) → form field and the Albanian message shown under it. */
const API_FIELDS: Record<string, [keyof CheckoutValues, string]> = {
  full_name: ["fullName", "Kontrolloni emrin dhe mbiemrin."],
  phone: ["phone", "Numri nuk duket i saktë, p.sh. 044 123 456."],
  email: ["email", "Email-i nuk duket i saktë."],
  city: ["city", "Nuk dërgojmë në këtë qytet. Zgjidhni një qytet nga lista."],
  address: ["address", "Kontrolloni adresën: rrugën, numrin ose fshatin."],
  note: ["note", "Shënimi përmban shenja që nuk pranohen ose është shumë i gjatë."],
};

/** Reads FastAPI's 422 list (`[{ loc: ["body", "phone"], ... }]`) into form field errors. */
function fieldErrorsFrom(detail: unknown): OrderFieldErrors {
  const fields: OrderFieldErrors = {};
  if (!Array.isArray(detail)) return fields;
  for (const entry of detail) {
    const loc: unknown = entry && typeof entry === "object" ? (entry as { loc?: unknown }).loc : null;
    if (!Array.isArray(loc) || loc[0] !== "body" || typeof loc[1] !== "string") continue;
    const mapped = API_FIELDS[loc[1]];
    if (mapped && !fields[mapped[0]]) fields[mapped[0]] = mapped[1];
  }
  return fields;
}

/** `Retry-After` in whole seconds, if the response carried a readable one. */
function retryAfterSeconds(res: Response): number | null {
  const raw = res.headers.get("Retry-After");
  const n = raw && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const orderError = (kind: OrderErrorKind, productIds?: number[]) =>
  new OrderError(ORDER_MESSAGES[kind], kind, productIds);

// ---------------------------------------------------------------------------------------------
// Idempotency key (contract: POST /orders, Idempotency)

/**
 * Contract v1.7, "cart only": the key is a random UUID bound to the current cart (never derived
 * from it). It is stored in sessionStorage next to a fingerprint of the cart lines (product ids and
 * quantities, sorted), so:
 * - editing the customer form keeps the key (the server answers 409 `idempotency_conflict` if an
 *   earlier attempt with this key already created an order with other details);
 * - changing the cart (lines or quantities) gets a new key;
 * - a 201 retires the key, so the next checkout starts fresh even with identical contents;
 * - a 409 `idempotency_conflict` keeps the key (the client never switches keys by itself).
 * An in-memory copy covers browsers that refuse sessionStorage.
 */
const ATTEMPT_STORAGE_KEY = "vpd-order-attempt";
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type OrderAttempt = { key: string; cart: string };
let memoryAttempt: OrderAttempt | null = null;

function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // randomUUID needs a secure context (e.g. not a phone on the dev server's LAN address).
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Order-independent fingerprint of the cart lines: "id:qty" per line, sorted. Only compared locally. */
export function cartFingerprint(items: Pick<CartItem, "productId" | "qty">[]): string {
  return items
    .map((i) => `${i.productId}:${i.qty}`)
    .sort()
    .join(",");
}

function readAttempt(): OrderAttempt | null {
  try {
    const raw = sessionStorage.getItem(ATTEMPT_STORAGE_KEY);
    if (raw) {
      const a = JSON.parse(raw) as Partial<OrderAttempt>;
      if (typeof a.key === "string" && typeof a.cart === "string") {
        return { key: a.key, cart: a.cart };
      }
    }
  } catch {
    // Unavailable or corrupt storage: fall back to memory.
  }
  return memoryAttempt;
}

/** The key for this cart: the stored one while the cart is unchanged, else a new random one. */
export function idempotencyKeyFor(items: Pick<CartItem, "productId" | "qty">[]): string {
  const cart = cartFingerprint(items);
  const current = readAttempt();
  if (current && current.cart === cart && UUID_V4_RE.test(current.key)) return current.key;
  const attempt = { key: newIdempotencyKey(), cart };
  memoryAttempt = attempt;
  try {
    sessionStorage.setItem(ATTEMPT_STORAGE_KEY, JSON.stringify(attempt));
  } catch {
    // Memory copy only.
  }
  return attempt.key;
}

/** Retires the current key after a successful order, so the next checkout gets a fresh one. */
export function clearOrderAttempt(): void {
  memoryAttempt = null;
  try {
    sessionStorage.removeItem(ATTEMPT_STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
}

// ---------------------------------------------------------------------------------------------
// POST /orders

/**
 * Sends the order to `POST /orders`. Only product ids and quantities go to the server: it reprices
 * everything and checks stock (never trust browser prices). Exactly one request per call and no
 * retries, ever (contract): when the outcome is unclear the customer decides, and resubmitting is
 * safe because the same `Idempotency-Key` goes with the same cart.
 */
export async function placeOrder(
  values: CheckoutValues,
  items: CartItem[],
): Promise<PlacedOrder> {
  const body = {
    full_name: values.fullName.trim(),
    phone: digitsOnly(values.phone),
    email: values.email.trim() || null,
    city: values.city,
    address: values.address.trim(),
    note: values.note.trim() || null,
    website: values.vpd_hp_7,
    items: items.map((i) => ({ product_id: i.productId, quantity: i.qty })),
  };

  const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
  // No orders server configured: never pretend an order was placed.
  if (!apiUrl) throw orderError("unavailable");

  const payload = JSON.stringify(body);
  const idempotencyKey = idempotencyKeyFor(items);
  let res: Response | null = null;
  try {
    res = await fetch(`${apiUrl}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: payload,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    res = null;
  }

  // Network error or timeout: the request may have reached the server.
  if (res === null) throw orderError("unknown_outcome");

  if (res.ok) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // Cut off while reading: the order probably exists; resubmitting returns it.
    }
    const record =
      data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    const orderNumber = record.order_number;
    if (typeof orderNumber !== "string" || !orderNumber) throw orderError("unknown_outcome");
    const total = record.total_cents;
    clearOrderAttempt();
    return {
      orderNumber,
      totalCents: Number.isSafeInteger(total) ? (total as number) : null,
    };
  }

  const err = await errorFromResponse(res, "/orders");
  if (err.status >= 500) throw orderError("unknown_outcome");
  if (err.status === 409) {
    if (err.code === "idempotency_conflict") {
      // Keep the key (contract v1.7): an order with it most likely exists already.
      throw orderError("idempotency_conflict");
    }
    throw orderError("cart_changed", err.extra?.productIds ?? []);
  }
  if (err.status === 429) {
    // Only readable if the API lists Retry-After in Access-Control-Expose-Headers.
    const seconds = retryAfterSeconds(res);
    throw new OrderError(
      seconds
        ? `Shumë tentime. Provoni përsëri pas ${seconds} sekondash.`
        : ORDER_MESSAGES.rate_limited,
      "rate_limited",
    );
  }
  if (err.status === 422) {
    const fields = fieldErrorsFrom(err.detail);
    if (Object.keys(fields).length > 0) {
      throw new OrderError(ORDER_MESSAGES.invalid, "invalid", [], fields);
    }
  }
  throw orderError("failed");
}
