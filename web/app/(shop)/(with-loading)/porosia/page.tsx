import type { Metadata } from "next";

import { CheckoutWizard } from "@/components/checkout/checkout-wizard";
import { Breadcrumbs } from "@/components/product/breadcrumbs";
import { getPublicSettings } from "@/lib/api/server";

export const metadata: Metadata = {
  title: "Porosia",
  robots: { index: false, follow: false },
};

// Static shell; the wizard runs in the browser on the saved cart. The store phone is the layout's
// cached settings call (no extra request).
export default async function CheckoutPage() {
  const { phone } = await getPublicSettings();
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
      <CheckoutWizard phone={phone} />
    </main>
  );
}
