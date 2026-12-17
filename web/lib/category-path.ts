import type { NavCategory } from "@/lib/site";

/**
 * Category URLs (contract v1.8 "Storefront URLs"): `/kategoria/<root>[/<child>…]`, the cumulative
 * slug path root first. The API filter only uses the last slug.
 */
export const categoryHref = (slugs: readonly string[]): string =>
  `/kategoria/${slugs.join("/")}`;

/**
 * The chain of categories (root → … → leaf) that `slugs` names in `tree`, or null when the path is
 * not a real chain (unknown slug, child under the wrong parent, empty path).
 */
export function findCategoryChain(
  tree: readonly NavCategory[],
  slugs: readonly string[],
): NavCategory[] | null {
  if (slugs.length === 0) return null;
  const chain: NavCategory[] = [];
  let level: readonly NavCategory[] = tree;
  for (const slug of slugs) {
    const next = level.find((c) => c.slug === slug);
    if (!next) return null;
    chain.push(next);
    level = next.children;
  }
  return chain;
}

/** Every category path in the tree, parents before children (for `generateStaticParams`). */
export function allCategoryPaths(tree: readonly NavCategory[]): string[][] {
  const out: string[][] = [];
  const walk = (nodes: readonly NavCategory[], prefix: string[]) => {
    for (const c of nodes) {
      const path = [...prefix, c.slug];
      out.push(path);
      walk(c.children, path);
    }
  };
  walk(tree, []);
  return out;
}

/** Cumulative path to the category with this slug anywhere in the tree, or null when unknown. */
export function categoryPathBySlug(
  tree: readonly NavCategory[],
  slug: string,
): string[] | null {
  for (const c of tree) {
    if (c.slug === slug) return [c.slug];
    const rest = categoryPathBySlug(c.children, slug);
    if (rest) return [c.slug, ...rest];
  }
  return null;
}
