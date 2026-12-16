import type { Metadata } from "next";

import { CheckoutWizard } from "@/components/checkout/checkout-wizard";
import { Breadcrumbs } from "@/components/product/breadcrumbs";

export const metadata: Metadata = {
  title: "Porosia",
  robots: { index: false, follow: false },
};

// Static shell; the wizard runs in the browser on the saved cart.
export default function CheckoutPage() {
  return (
    <main className="px-3 pt-2 sm:px-[5%]">
      <Breadcrumbs
        items={[
          { label: "Kryefaqja", href: "/" },
          { label: "Shporta", href: "/shporta" },
          { label: "Porosia" },
        ]}
      />
      <h1 className="mt-4 mb-6 text-[clamp(26px,2.8vw,40px)] leading-none font-bold tracking-[-0.03em] text-ink">
        Përfundo porosinë
      </h1>
      <CheckoutWizard />
    </main>
  );
}
