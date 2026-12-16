import { Banknote, PhoneCall } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SectionHeading } from "@/components/home/section-heading";
import { TrustSection } from "@/components/home/trust-section";
import { Breadcrumbs } from "@/components/product/breadcrumbs";
import { ProductCard } from "@/components/product/product-card";
import { ProductGallery } from "@/components/product/product-gallery";
import { ProductPurchase } from "@/components/product/product-purchase";
import { ShareLinks } from "@/components/product/share-links";
import {
  demoProductDetails,
  discountPercent,
  getDemoProduct,
  getDemoRelated,
} from "@/lib/products";
import { navCategories } from "@/lib/site";

type Params = { slug: string };

// Every product page is pre-rendered at build time (no server work per visit). When the catalogue
// API lands this switches to ISR with on-demand revalidation from the admin (PLAN.md Phase 5).
export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return demoProductDetails.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = getDemoProduct(slug);
  if (!product) return {};
  return {
    title: product.name,
    description: product.shortDescription,
    openGraph: {
      title: product.name,
      description: product.shortDescription,
      images: [product.images[0]],
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { slug } = await params;
  const product = getDemoProduct(slug);
  if (!product) notFound();

  const category = navCategories.find((c) => c.slug === product.categorySlug);
  const off = discountPercent(product);
  const related = getDemoRelated(product);
  const path = `/produkti/${product.slug}`;

  return (
    <main className="pb-24">
      <div className="px-3 pt-2 sm:px-[5%]">
        <Breadcrumbs
          items={[
            { label: "Kryefaqja", href: "/" },
            ...(category
              ? [{ label: category.label, href: `/kategoria/${category.slug}` }]
              : []),
            { label: product.name },
          ]}
        />

        <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-12 xl:gap-16">
          <ProductGallery
            images={product.images}
            name={product.name}
            badge={off !== null ? `−${off}%` : null}
          />

          <div className="grid content-start gap-6 lg:sticky lg:top-40 lg:self-start">
            <div className="grid gap-3">
              <h1 className="text-[clamp(26px,2.8vw,42px)] leading-[1.08] font-bold tracking-[-0.03em] text-ink text-balance">
                {product.name}
              </h1>
              <p className="max-w-[52ch] text-[15.5px] leading-relaxed text-neutral-600">
                {product.shortDescription}
              </p>
            </div>

            <ProductPurchase
              productId={product.id}
              slug={product.slug}
              name={product.name}
              image={product.images[0]}
              priceCents={product.priceCents}
              salePriceCents={product.salePriceCents}
              stock={product.stock}
            />

            <div className="grid gap-2.5 rounded-xl bg-brand/[.06] p-4 text-[14px] text-ink sm:p-5">
              <p className="flex items-center gap-2.5">
                <Banknote
                  className="size-[18px] shrink-0 text-brand"
                  aria-hidden
                />
                <span>
                  <strong className="font-semibold">Pagesë në dorëzim</strong>:
                  paguani me para në dorë kur t’ju arrijë porosia.
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <PhoneCall
                  className="size-[18px] shrink-0 text-brand"
                  aria-hidden
                />
                <span>Pas porosisë ju telefonojmë për konfirmim.</span>
              </p>
            </div>

            <dl className="grid gap-2.5 border-t border-black/[.08] pt-5 text-[14px]">
              <div className="flex gap-2">
                <dt className="font-semibold text-ink">Kodi:</dt>
                <dd className="text-neutral-600">{product.sku}</dd>
              </div>
              {category && (
                <div className="flex gap-2">
                  <dt className="font-semibold text-ink">Kategoria:</dt>
                  <dd>
                    <Link
                      href={`/kategoria/${category.slug}`}
                      className="text-neutral-600 underline-offset-4 hover:text-brand hover:underline"
                    >
                      {category.label}
                    </Link>
                  </dd>
                </div>
              )}
            </dl>
            <ShareLinks path={path} title={product.name} />
          </div>
        </div>

        <section
          aria-labelledby="pershkrimi-title"
          className="mt-12 grid gap-6 rounded-xl bg-white p-6 shadow-[inset_0_0_0_1px_rgba(26,26,26,.06)] sm:mt-16 sm:p-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-14"
        >
          <div>
            <h2
              id="pershkrimi-title"
              className="mb-4 text-[clamp(20px,2vw,26px)] leading-none font-semibold tracking-[0.02em] text-ink uppercase"
            >
              Përshkrimi
            </h2>
            <p className="max-w-[68ch] text-[15.5px] leading-relaxed text-neutral-600">
              {product.description}
            </p>
          </div>
          <div>
            <h3 className="mb-4 text-[13px] font-semibold tracking-[0.08em] text-neutral-500 uppercase">
              Karakteristikat
            </h3>
            <ul className="grid gap-2.5">
              {product.features.map((f) => (
                <li
                  key={f}
                  className="flex items-start gap-2.5 text-[15px] text-ink"
                >
                  <span
                    className="mt-2 size-1.5 shrink-0 rounded-full bg-brand"
                    aria-hidden
                  />
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {related.length > 0 && (
        <section
          aria-labelledby="ngjashme-title"
          className="mt-12 px-3 sm:mt-16 sm:px-[5%]"
        >
          <SectionHeading
            id="ngjashme-title"
            title="Produkte të ngjashme"
            href={category ? `/kategoria/${category.slug}` : "/kerko"}
          />
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-6 lg:gap-5">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      <TrustSection />
    </main>
  );
}
