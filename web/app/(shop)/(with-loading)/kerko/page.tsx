import type { Metadata } from "next";
import { Suspense } from "react";

import { SearchResults } from "@/components/catalog/search-results";
import { Breadcrumbs } from "@/components/product/breadcrumbs";
import { ProductCardsSkeleton, Skeleton } from "@/components/skeletons/skeleton";

export const metadata: Metadata = {
  title: "Kërkimi",
  robots: { index: false, follow: true },
  alternates: { canonical: "/kerko" },
};

/**
 * Static shell. No `searchParams` on the server: `SearchResults` reads `q` in the browser (inside
 * this Suspense boundary, which keeps the route static) and fetches results straight from FastAPI.
 * One cached HTML file serves every search; a search costs Vercel nothing beyond that file.
 */
export default function SearchPage() {
  return (
    <main className="pb-24">
      <div className="px-3 pt-2 sm:px-[5%]">
        <Breadcrumbs items={[{ label: "Kryefaqja", href: "/" }, { label: "Kërkimi" }]} />
        <Suspense
          fallback={
            <div role="status" aria-label="Duke ngarkuar">
              <Skeleton className="mt-5 h-10 w-[min(420px,80%)]" />
              <div className="mt-12 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:gap-5 xl:grid-cols-4">
                <ProductCardsSkeleton count={4} />
              </div>
            </div>
          }
        >
          <SearchResults />
        </Suspense>
      </div>
    </main>
  );
}
