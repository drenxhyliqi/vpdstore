import Link from "next/link";

import { brands } from "@/lib/brands";

/** Flat brand logos (no motion, no shadows): swipe row on phones, grid from sm. Links filter search by brand. */
export function BrandsSection() {
  if (brands.length === 0) return null;

  return (
    <section
      aria-labelledby="markat-title"
      className="mt-10 px-3 sm:mt-14 sm:px-[5%]"
    >
      <h2
        id="markat-title"
        className="mb-4 text-[clamp(20px,2vw,26px)] leading-none font-semibold tracking-[0.02em] text-ink uppercase sm:mb-6"
      >
        Markat tona
      </h2>
      {/* Phone: swipeable snap row (CSS only, no autoplay), bleeding to the screen edge. sm+: grid. */}
      <ul
        aria-label="Markat"
        className="-mx-3 flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-8 lg:gap-5 [&::-webkit-scrollbar]:hidden"
      >
        {brands.map((b) => (
          <li key={b.slug} className="w-[38%] shrink-0 snap-start sm:w-auto">
            <Link
              href={`/kerko?brand=${b.slug}`}
              aria-label={b.name}
              className="grid h-20 place-items-center rounded-xl border border-black/[.07] bg-white px-5 transition-colors duration-200 hover:border-black/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:h-24"
            >
              {b.logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- small static logo, no optimisation needed
                <img
                  src={b.logo}
                  alt=""
                  className="max-h-10 w-auto max-w-full object-contain sm:max-h-12"
                />
              ) : (
                <span className="text-[19px] font-extrabold tracking-[0.04em] text-ink uppercase sm:text-[21px]">
                  {b.name}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
