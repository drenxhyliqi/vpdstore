import type { Metadata } from "next";
import { Suspense } from "react";

import { OrderSuccess } from "@/components/checkout/order-success";
import { Skeleton } from "@/components/skeletons/skeleton";
import { getPublicSettings } from "@/lib/api/server";

export const metadata: Metadata = {
  title: "Porosia u pranua",
  robots: { index: false, follow: false },
};

// Static page; the order number comes from the query string and is read in the browser.
// The store phone is the layout's cached settings call (no extra request).
export default async function OrderSuccessPage() {
  const { phone } = await getPublicSettings();
  return (
    <main className="px-3 pt-6 sm:px-[5%]">
      <Suspense
        fallback={
          <Skeleton className="mx-auto h-96 max-w-[640px] rounded-xl" />
        }
      >
        <OrderSuccess phone={phone} />
      </Suspense>
    </main>
  );
}
