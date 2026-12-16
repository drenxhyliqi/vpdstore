import { BackToTop } from "@/components/layout/back-to-top";
import { BestSellersSection } from "@/components/home/best-sellers-section";
import { BrandsSection } from "@/components/home/brands-section";
import { CategoriesSection } from "@/components/home/categories-section";
import { HeroCarousel } from "@/components/home/hero-carousel";
import { NewestSection } from "@/components/home/newest-section";
import { SaleSection } from "@/components/home/sale-section";
import { TrustSection } from "@/components/home/trust-section";

export default function HomePage() {
  return (
    <main>
      <HeroCarousel />
      <CategoriesSection />
      <SaleSection />
      <NewestSection />
      <BrandsSection />
      <BestSellersSection />
      <TrustSection />
      <BackToTop />
    </main>
  );
}
