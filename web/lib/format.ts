/** Format integer cents as Albanian-style EUR: 999 -> "9,99 €", 123456 -> "1.234,56 €". */
export function formatPrice(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  const euros = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const rest = (abs % 100).toString().padStart(2, "0");
  return `${sign}${euros},${rest} €`;
}

/**
 * Parses a euro amount typed by a customer ("12", "12,5", "12,50", "1.234,50", "12.50", "12 €")
 * into integer cents. Comma is the decimal mark; dots are thousands separators unless the text has
 * no comma and the dot is followed by one or two digits ("12.50", as in URLs). Returns null when
 * the text is not a valid non-negative amount with at most two decimals.
 */
export function parseEuroInput(text: string): number | null {
  let t = text.replace(/[\s €]/g, "");
  if (!t) return null;
  if (t.includes(",")) {
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (!/^\d+\.\d{1,2}$/.test(t)) {
    t = t.replace(/\./g, "");
  }
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

/** Cents as an editable input value: 1250 -> "12,50", 1200 -> "12". */
export function centsToEuroInput(cents: number): string {
  const euros = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(euros) : `${euros},${String(rest).padStart(2, "0")}`;
}

/** Cents as a URL value in euros: 1250 -> "12.5", 1200 -> "12". */
export function centsToUrlEuros(cents: number): string {
  const euros = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? String(euros) : `${euros}.${String(rest).padStart(2, "0").replace(/0$/, "")}`;
}
