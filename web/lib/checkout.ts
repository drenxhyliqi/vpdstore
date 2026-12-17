import { z } from "zod";

import { errorFromResponse } from "@/lib/api/errors";
import type { CartItem } from "@/lib/cart-store";

/** Kosovo municipalities for the city select. TODO: load from `GET /settings/public` (admin-editable). */
export const deliveryCities = [
  "Prishtinë",
  "Prizren",
  "Pejë",
  "Gjakovë",
  "Ferizaj",
  "Gjilan",
  "Mitrovicë",
  "Podujevë",
  "Vushtrri",
  "Suharekë",
  "Rahovec",
  "Drenas",
  "Lipjan",
  "Malishevë",
  "Kamenicë",
  "Viti",
  "Deçan",
  "Istog",
  "Klinë",
  "Skënderaj",
  "Dragash",
  "Fushë Kosovë",
  "Kaçanik",
  "Shtime",
  "Obiliq",
  "Novobërdë",
  "Junik",
  "Mamushë",
  "Hani i Elezit",
  "Graçanicë",
  "Shtërpcë",
  "Ranillug",
  "Kllokot",
  "Partesh",
  "Mitrovicë e Veriut",
  "Zveçan",
  "Zubin Potok",
  "Leposaviq",
].sort((a, b) => a.localeCompare(b, "sq"));

/** Strip spaces, dashes, dots and brackets so "044 123-456" and "+383 44 123 456" compare equal. */
const digitsOnly = (v: string) => v.replace(/[\s\-.()/]/g, "");

/** Kosovo mobile (04x) or landline (02x/03x), local or international form. */
const PHONE_RE = /^(?:\+383|00383|0)(?:4[3-9]\d{6}|[23]\d{7})$/;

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

export const deliverySchema = z.object({
  city: z
    .string()
    .refine((v) => deliveryCities.includes(v), "Zgjidhni qytetin."),
  address: z
    .string()
    .trim()
    .min(5, "Shkruani adresën: rrugën, numrin ose fshatin.")
    .max(250, "Adresa është shumë e gjatë."),
  note: z.string().trim().max(500, "Shënimi është shumë i gjatë."),
});

export const checkoutSchema = contactSchema
  .extend(deliverySchema.shape)
  .extend({
    /** Honeypot: hidden from people, bots fill it. The server rejects orders where it's set. */
    website: z.string(),
  });

export type CheckoutValues = z.infer<typeof checkoutSchema>;

export const emptyCheckout: CheckoutValues = {
  fullName: "",
  phone: "",
  email: "",
  city: "",
  address: "",
  note: "",
  website: "",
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

export type PlacedOrder = { orderNumber: string; demo: boolean };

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
  | "unavailable"
  | "failed";

export class OrderError extends Error {
  readonly kind: OrderErrorKind;
  /** `out_of_stock` / `price_changed`: the cart lines the server named (`extra.product_ids`). */
  readonly productIds: number[];

  constructor(message: string, kind: OrderErrorKind, productIds: number[] = []) {
    super(message);
    this.name = "OrderError";
    this.kind = kind;
    this.productIds = productIds;
  }
}

const ORDER_MESSAGES = {
  unknown_outcome:
    "Nuk jemi të sigurt nëse porosia juaj u regjistrua. Mos e bëni porosinë nga e para: shtypni sërish «Konfirmo porosinë» (porosia nuk regjistrohet dy herë) ose na telefononi:",
  cart_changed:
    "Disa produkte nuk janë më në stok ose çmimi ka ndryshuar. Kontrolloni shportën.",
  idempotency_conflict:
    "Të dhënat e porosisë ndryshuan pas tentimit të mëparshëm. Kontrolloni shportën dhe të dhënat, pastaj konfirmoni përsëri. Nëse mendoni se porosia është dërguar tashmë, na telefononi:",
  rate_limited: "Shumë tentime. Provoni përsëri pas një minute.",
  unavailable: "Porositë online nuk janë aktive ende. Na telefononi për të porositur.",
  failed:
    "Porosia nuk u dërgua. Kontrolloni internetin dhe provoni përsëri, ose na telefononi.",
} as const satisfies Record<OrderErrorKind, string>;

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
    website: values.website,
    items: items.map((i) => ({ product_id: i.productId, quantity: i.qty })),
  };

  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!apiUrl && process.env.NODE_ENV === "production") {
    // No orders server configured for this deployment yet: never fake an order in production.
    throw orderError("unavailable");
  }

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

  // TODO(task 2.3): remove once `POST /orders` exists. Development only, so the wizard can be
  // tried end to end; production never fakes an order. A 5xx never gets here.
  if (
    process.env.NODE_ENV !== "production" &&
    (res === null || res.status === 404)
  ) {
    clearOrderAttempt();
    const n = Math.floor(Math.random() * 900000) + 100000;
    return { orderNumber: `VPD-${new Date().getFullYear()}-${n}`, demo: true };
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
    const orderNumber =
      data && typeof data === "object" && "order_number" in data
        ? (data as { order_number: unknown }).order_number
        : null;
    if (typeof orderNumber !== "string" || !orderNumber) throw orderError("unknown_outcome");
    clearOrderAttempt();
    return { orderNumber, demo: false };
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
  if (err.status === 429) throw orderError("rate_limited");
  throw orderError("failed");
}
