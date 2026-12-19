import type { Metadata } from "next";

import { BackToTop } from "@/components/layout/back-to-top";
import { BestSellersSection } from "@/components/home/best-sellers-section";
import { BrandsSection } from "@/components/home/brands-section";
import { CategoriesSection } from "@/components/home/categories-section";
import { HeroCarousel } from "@/components/home/hero-carousel";
import { NewestSection } from "@/components/home/newest-section";
import { SaleSection } from "@/components/home/sale-section";
import { TrustSection } from "@/components/home/trust-section";
import { getCategories, getHome, getPublicSettings } from "@/lib/api/server";

// Relative to `metadataBase` (the configured site URL), like the category and offers pages.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { url: "/" },
};

/**
 * Static (ISR) homepage. `getHome()` is tagged `home`/`products`/`categories`; categories and settings
 * are the same cached, deduplicated calls the shop layout makes, so a render costs three API calls.
 */
export default async function HomePage() {
  const [home, categories, settings] = await Promise.all([
    getHome(),
    getCategories(),
    getPublicSettings(),
  ]);
  const activeSlugs = new Set(categories.map((c) => c.slug));

  return (
    <main>
      <HeroCarousel slides={home.slides} />
      <CategoriesSection activeSlugs={activeSlugs} />
      <SaleSection products={home.sale} />
      <NewestSection products={home.newest} />
      <BrandsSection />
      <BestSellersSection products={home.bestSelling} />
      <TrustSection phone={settings.phone} />
      <BackToTop />
    </main>
  );
}
