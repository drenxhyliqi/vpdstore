import { ProductCard } from "@/components/product/product-card";
import type { ProductCardData } from "@/lib/products";
import { homePromos } from "@/lib/promos";

import { PromoBanner } from "./promo-banner";
import { SectionHeading } from "./section-heading";

const MAX_CARDS = 12;

/** Two wide promo banners, then the newest products grid. */
export function NewestSection({ products: all }: { products: ProductCardData[] }) {
  const products = all.slice(0, MAX_CARDS);

  return (
    <>
      {homePromos.length > 0 && (
        <section aria-label="Oferta të veçanta" className="mt-10 grid gap-3 px-3 sm:mt-14 sm:gap-4 sm:px-[5%] md:grid-cols-2 lg:gap-5">
          {homePromos.slice(0, 2).map((promo) => (
            <PromoBanner key={promo.id} promo={promo} />
          ))}
        </section>
      )}

      {products.length > 0 && (
        <section aria-labelledby="me-te-fundit-title" className="mt-10 px-3 sm:mt-14 sm:px-[5%]">
          <SectionHeading id="me-te-fundit-title" title="Më të fundit" href="/kerko?sort=newest" />
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-6 lg:gap-5">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
