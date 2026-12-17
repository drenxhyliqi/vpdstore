import type { Metadata } from "next";

import { CartView } from "@/components/cart/cart-view";
import { Breadcrumbs } from "@/components/product/breadcrumbs";

export const metadata: Metadata = {
  title: "Shporta",
  robots: { index: false, follow: true },
};

// Static shell; the cart itself lives in the browser and renders client-side.
export default function CartPage() {
  return (
    <main className="px-3 pt-2 sm:px-[5%]">
      <Breadcrumbs
        items={[{ label: "Kryefaqja", href: "/" }, { label: "Shporta" }]}
      />
      <h1 className="mt-4 mb-6 text-[clamp(26px,2.8vw,40px)] leading-none font-bold tracking-[-0.03em] text-ink">
        Shporta
      </h1>
      <CartView />
    </main>
  );
}
