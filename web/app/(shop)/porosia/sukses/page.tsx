import type { Metadata } from "next";
import { Suspense } from "react";

import { OrderSuccess } from "@/components/checkout/order-success";
import { Skeleton } from "@/components/skeletons/skeleton";

export const metadata: Metadata = {
  title: "Porosia u pranua",
  robots: { index: false, follow: false },
};

// Static page; the order number comes from the query string and is read in the browser.
export default function OrderSuccessPage() {
  return (
    <main className="px-3 pt-6 sm:px-[5%]">
      <Suspense
        fallback={
          <Skeleton className="mx-auto h-96 max-w-[640px] rounded-xl" />
        }
      >
        <OrderSuccess />
      </Suspense>
    </main>
  );
}
