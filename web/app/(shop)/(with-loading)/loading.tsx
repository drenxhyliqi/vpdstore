import Image from "next/image";

/**
 * Simple loading screen while the next page is fetched: the VPD mark and a thin red bar.
 * Static, CSS-only; pages are pre-built, so it is usually seen only on slow connections.
 *
 * It lives in the `(with-loading)` route group on purpose: a loading boundary wraps the pages below
 * it in Suspense, and a page that calls `notFound()` inside one answers 404 content with a 200
 * status (Next.js streams the shell first). Pages that can 404 (`/produkti/[slug]`, later
 * `/kategoria/...`) therefore sit outside this group, so unknown slugs get a real, cached 404.
 */
export default function ShopLoading() {
  return (
    <main
      aria-busy="true"
      className="grid min-h-[60svh] place-items-center px-3 sm:px-[5%]"
    >
      <div role="status" className="grid justify-items-center gap-5">
        <Image
          src="/logo-icon.png"
          alt=""
          width={320}
          height={260}
          unoptimized
          className="h-12 w-auto animate-[logo-breathe_1.6s_ease-in-out_infinite]"
        />
        <span
          aria-hidden
          className="block h-[3px] w-32 overflow-hidden rounded-full bg-black/[.08]"
        >
          <span className="block h-full w-full origin-left animate-[route-progress_1.1s_ease-in-out_infinite] rounded-full bg-brand" />
        </span>
        <span className="sr-only">Duke ngarkuar…</span>
      </div>
    </main>
  );
}
