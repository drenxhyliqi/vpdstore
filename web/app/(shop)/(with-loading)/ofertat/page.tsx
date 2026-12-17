import type { Metadata } from "next";

import { ProductListing } from "@/components/catalog/product-listing";
import { Breadcrumbs } from "@/components/product/breadcrumbs";
import { OFFERS_DEFAULT_SORT } from "@/lib/api/query";
import { getOffersFirstPage } from "@/lib/api/server";
import type { ApiProductSort } from "@/lib/api/types";

const DESCRIPTION =
  "Produktet me zbritje në VPD Store: çmime të ulura për kuzhinën, shtëpinë dhe më shumë, me pagesë në dorëzim.";

export const metadata: Metadata = {
  title: "Ofertat",
  description: DESCRIPTION,
  alternates: { canonical: "/ofertat" },
  openGraph: { title: "Ofertat", description: DESCRIPTION, url: "/ofertat" },
};

const SORTS: readonly ApiProductSort[] = [
  "discount",
  "newest",
  "price_asc",
  "price_desc",
  "best_selling",
];

/**
 * ISR: page 1 of the products on sale, biggest discount first (`getOffersFirstPage`, tags
 * `products` + `categories`). Sort, price, stock and later pages are browser → FastAPI fetches in
 * `ProductListing`; `on_sale` is fixed, so its toggle is hidden.
 */
export default async function OffersPage() {
  const firstPage = await getOffersFirstPage();

  return (
    <main className="pb-24">
      <div className="px-3 pt-2 sm:px-[5%]">
        <Breadcrumbs items={[{ label: "Kryefaqja", href: "/" }, { label: "Ofertat" }]} />
        <header className="mt-5 grid gap-2">
          <h1 className="flex items-center gap-3 text-[clamp(26px,2.8vw,42px)] leading-[1.08] font-bold tracking-[-0.03em] text-ink">
            Ofertat
            <span className="rounded-md bg-brand px-2.5 py-1 text-[clamp(13px,1.1vw,16px)] leading-none font-bold tracking-normal text-white">
              %
            </span>
          </h1>
          <p className="max-w-[60ch] text-[15.5px] leading-relaxed text-neutral-600">
            Produkte me çmime të ulura për një kohë të kufizuar. Paguani në dorëzim.
          </p>
        </header>

        <ProductListing
          fixed={{ onSale: true }}
          initial={firstPage}
          defaultSort={OFFERS_DEFAULT_SORT}
          sorts={SORTS}
          showOnSaleFilter={false}
          emptyTitle="Për momentin nuk ka oferta"
        />
      </div>
    </main>
  );
}
