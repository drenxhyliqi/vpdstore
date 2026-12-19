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
  getProduct,
  getProductSlugs,
  getPublicSettings,
} from "@/lib/api/server";
import { discountPercent } from "@/lib/products";

type Params = { slug: string };

/**
 * ISR. Every active product is pre-rendered at build time from `GET /products/slugs`. A product
 * created later renders on its first visit and is then cached like the others (`dynamicParams`);
 * an unknown slug is a cached 404. Freshness comes from `revalidateTag("product:<slug>")` etc.
 * This route must stay outside a `loading.tsx` boundary, or `notFound()` answers with status 200
 * (see `app/(shop)/(with-loading)/loading.tsx`).
 */
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Params[]> {
  const slugs = await getProductSlugs();
  return slugs.map(({ slug }) => ({ slug }));
}

/** `/kategoria/<root>/.../<slug>` for each level of the API's breadcrumb path. */
function categoryHrefs(path: { slug: string }[]): string[] {
  return path.map(
    (_, i) =>
      `/kategoria/${path
        .slice(0, i + 1)
        .map((c) => c.slug)
        .join("/")}`,
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  // Same cached, deduplicated call as the page below.
  const product = await getProduct(slug);
  if (!product) notFound();
  const image = product.images[0];
  const path = `/produkti/${product.slug}`;
  return {
    title: product.name,
    description: product.shortDescription,
    // Relative to `metadataBase` (the configured site URL), like the category and offers pages.
    alternates: { canonical: path },
    openGraph: {
      title: product.name,
      description: product.shortDescription,
      url: path,
      images: image ? [image] : undefined,
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { slug } = await params;
  const [product, settings] = await Promise.all([
    getProduct(slug),
    getPublicSettings(),
  ]);
  if (!product) notFound();

  const crumbs = product.breadcrumbs.length
    ? product.breadcrumbs
    : [{ slug: product.categorySlug, label: product.categoryName }];
  const crumbHrefs = categoryHrefs(crumbs);
  const categoryHref = crumbHrefs[crumbHrefs.length - 1];
  const off = discountPercent(product);
  const related = product.related;
  const path = `/produkti/${product.slug}`;

  return (
    <main className="pb-24">
      <div className="px-3 pt-2 sm:px-[5%]">
        <Breadcrumbs
          items={[
            { label: "Kryefaqja", href: "/" },
            ...crumbs.map((c, i) => ({ label: c.label, href: crumbHrefs[i] })),
            { label: product.name },
          ]}
        />

        <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-12 xl:gap-16">
          <ProductGallery
            images={product.images}
            alts={product.imageAlts}
            name={product.name}
            badge={off !== null ? `−${off}%` : null}
          />

          <div className="grid content-start gap-6 lg:sticky lg:top-40 lg:self-start">
            <div className="grid gap-3">
              <h1 className="text-[clamp(26px,2.8vw,42px)] leading-[1.08] font-bold tracking-[-0.03em] text-ink text-balance">
                {product.name}
              </h1>
              {product.shortDescription && (
                <p className="max-w-[52ch] text-[15.5px] leading-relaxed text-neutral-600">
                  {product.shortDescription}
                </p>
              )}
            </div>

            <ProductPurchase
              productId={product.id}
              slug={product.slug}
              name={product.name}
              image={product.images[0] ?? null}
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
              <div className="flex gap-2">
                <dt className="font-semibold text-ink">Kategoria:</dt>
                <dd>
                  <Link
                    href={categoryHref}
                    className="text-neutral-600 underline-offset-4 hover:text-brand hover:underline"
                  >
                    {product.categoryName}
                  </Link>
                </dd>
              </div>
              {product.brand && (
                <div className="flex gap-2">
                  <dt className="font-semibold text-ink">Marka:</dt>
                  <dd className="text-neutral-600">{product.brand}</dd>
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
          {product.features.length > 0 && (
            <div>
              <h3 className="mb-4 text-[13px] font-semibold tracking-[0.08em] text-neutral-500 uppercase">
                Karakteristikat
              </h3>
              <ul className="grid gap-2.5">
                {product.features.map((f, i) => (
                  <li
                    key={`${i}:${f}`}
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
          )}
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
            href={categoryHref}
          />
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-6 lg:gap-5">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      <TrustSection phone={settings.phone} />
    </main>
  );
}
