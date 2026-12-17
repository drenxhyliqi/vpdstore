import { ProductCard } from "@/components/product/product-card";
import type { ProductCardData } from "@/lib/products";

import { SectionHeading } from "./section-heading";

const MAX_CARDS = 6;

export function BestSellersSection({ products: all }: { products: ProductCardData[] }) {
  const products = all.slice(0, MAX_CARDS);
  if (products.length === 0) return null;

  return (
    <section aria-labelledby="me-te-shiturat-title" className="mt-10 px-3 sm:mt-14 sm:px-[5%]">
      <SectionHeading id="me-te-shiturat-title" title="Më të shiturat" href="/kerko?sort=best_selling" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-6 lg:gap-5">
        {products.map((p, i) => (
          <ProductCard key={p.id} product={p} rank={i + 1} />
        ))}
      </div>
    </section>
  );
}
