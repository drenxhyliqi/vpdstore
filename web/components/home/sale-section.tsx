import { ProductCard } from "@/components/product/product-card";
import type { ProductCardData } from "@/lib/products";

import { SalePromo } from "./sale-promo";
import { SectionHeading } from "./section-heading";

const MAX_CARDS = 8;

export function SaleSection({ products: all }: { products: ProductCardData[] }) {
  const products = all.slice(0, MAX_CARDS);
  if (products.length === 0) return null;

  return (
    <section aria-labelledby="zbritje-title" className="mt-10 px-3 sm:mt-14 sm:px-[5%]">
      <SectionHeading id="zbritje-title" title="Zbritje" href="/ofertat" />

      {/* Promo tile spans 2 columns × 2 rows on large screens; cards fill the 4 columns beside it. */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-6 lg:gap-5">
        <SalePromo className="col-span-2 md:col-span-4 lg:col-span-2 lg:row-span-2" />
        {products.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </section>
  );
}
