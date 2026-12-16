import { z } from "zod";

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

export class OrderError extends Error {}

/**
 * Sends the order to `POST /orders`. Only product ids and quantities go to the server: it reprices
 * everything and checks stock (never trust browser prices). One request per order, no retries.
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
  let res: Response | null = null;
  if (!apiUrl && process.env.NODE_ENV === "production") {
    // No orders server configured for this deployment yet: never fake an order in production.
    throw new OrderError(
      "Porositë online nuk janë aktive ende. Na telefononi për të porositur.",
    );
  }
  try {
    res = await fetch(`${apiUrl}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    res = null;
  }

  if (res?.ok) {
    const data = (await res.json()) as { order_number: string };
    return { orderNumber: data.order_number, demo: false };
  }

  // TODO(Phase 3 backend): remove once `POST /orders` exists. Development only, so the wizard can be
  // tried end to end; production never fakes an order.
  if (
    process.env.NODE_ENV !== "production" &&
    (res === null || res.status === 404)
  ) {
    const n = Math.floor(Math.random() * 900000) + 100000;
    return { orderNumber: `VPD-${new Date().getFullYear()}-${n}`, demo: true };
  }

  if (res?.status === 409)
    throw new OrderError(
      "Disa produkte nuk janë më në stok ose çmimi ka ndryshuar. Kontrolloni shportën.",
    );
  if (res?.status === 429)
    throw new OrderError("Shumë tentime. Provoni përsëri pas një minute.");
  throw new OrderError(
    "Porosia nuk u dërgua. Kontrolloni internetin dhe provoni përsëri, ose na telefononi.",
  );
}
