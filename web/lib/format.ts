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
