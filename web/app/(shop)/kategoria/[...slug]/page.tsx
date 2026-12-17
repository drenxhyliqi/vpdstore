import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CategoryChips } from "@/components/catalog/category-chips";
import { ProductListing } from "@/components/catalog/product-listing";
import { Breadcrumbs } from "@/components/product/breadcrumbs";
import { getCategories, getCategoryFirstPage } from "@/lib/api/server";
import { DEFAULT_SORT } from "@/lib/api/query";
import type { ApiProductSort } from "@/lib/api/types";
import { allCategoryPaths, categoryHref, findCategoryChain } from "@/lib/category-path";

type Params = { slug: string[] };

const SORTS: readonly ApiProductSort[] = [
  "newest",
  "price_asc",
  "price_desc",
  "best_selling",
  "discount",
];

/**
 * ISR (decision D2). The server renders the breadcrumbs, title, subcategory chips and page 1 with
 * the default sort; filters, sort and later pages are browser → FastAPI fetches in
 * `ProductListing`, with the state in the URL via `history.replaceState`. Nothing here reads
 * `searchParams`, so `/kategoria/kuzhina?sort=price_asc` is served from the same static page.
 * Every category path is pre-rendered; a category added later renders once and is cached
 * (`dynamicParams`). A path that is not a real chain is a cached 404: this route stays outside the
 * `(with-loading)` group, whose loading boundary would answer `notFound()` with a 200.
 */
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Params[]> {
  const tree = await getCategories();
  return allCategoryPaths(tree).map((slug) => ({ slug }));
}

async function resolve(params: Promise<Params>) {
  const { slug } = await params;
  // Same cached, deduplicated call as the shop layout.
  const chain = findCategoryChain(await getCategories(), slug);
  if (!chain) notFound();
  return chain;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const chain = await resolve(params);
  const leaf = chain[chain.length - 1];
  const path = categoryHref(chain.map((c) => c.slug));
  const description =
    leaf.blurb?.trim() ||
    `${leaf.label} në VPD Store: çmime të mira, pagesë në dorëzim dhe dërgesë në gjithë Kosovën.`;
  return {
    title: leaf.label,
    description,
    alternates: { canonical: path },
    openGraph: { title: leaf.label, description, url: path },
  };
}

export default async function CategoryPage({ params }: { params: Promise<Params> }) {
  const chain = await resolve(params);
  const leaf = chain[chain.length - 1];
  const parent = chain.length > 1 ? chain[chain.length - 2] : null;
  const slugs = chain.map((c) => c.slug);
  const firstPage = await getCategoryFirstPage(leaf.slug);
  // In the tree but unknown to /products: the category went inactive between the two cached calls.
  if (!firstPage) notFound();

  // Children of this category; for a leaf, its siblings (so the chips row keeps you oriented).
  const chips = leaf.children.length
    ? leaf.children.map((c) => ({ label: c.label, href: categoryHref([...slugs, c.slug]) }))
    : (parent?.children ?? []).map((c) => ({
        label: c.label,
        href: categoryHref([...slugs.slice(0, -1), c.slug]),
        current: c.slug === leaf.slug,
      }));

  return (
    <main className="pb-24">
      <div className="px-3 pt-2 sm:px-[5%]">
        <Breadcrumbs
          items={[
            { label: "Kryefaqja", href: "/" },
            ...chain.map((c, i) =>
              i === chain.length - 1
                ? { label: c.label }
                : { label: c.label, href: categoryHref(slugs.slice(0, i + 1)) },
            ),
          ]}
        />
        <header className="mt-5 grid gap-2">
          <h1 className="text-[clamp(26px,2.8vw,42px)] leading-[1.08] font-bold tracking-[-0.03em] text-ink">
            {leaf.label}
          </h1>
          {leaf.blurb && (
            <p className="max-w-[60ch] text-[15.5px] leading-relaxed text-neutral-600">
              {leaf.blurb}
            </p>
          )}
        </header>
        {chips.length > 0 && <CategoryChips chips={chips} />}

        <ProductListing
          fixed={{ category: leaf.slug }}
          initial={firstPage}
          defaultSort={DEFAULT_SORT}
          sorts={SORTS}
          emptyTitle="Nuk ka produkte në këtë kategori"
        />
      </div>
    </main>
  );
}
