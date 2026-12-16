import { ArrowRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Large promo tile beside the sale grid: photo with the copy on its plain left wall.
 * Tall (3:4-ish) on large screens, wide on tablets/phones; the focus point keeps the toaster in view.
 * In Phase 4 the admin uploads this image (Banner model, position "sale").
 */
export function SalePromo({ className }: { className?: string }) {
  return (
    <Link
      href="/ofertat"
      className={cn(
        "group/promo relative isolate flex min-h-[300px] flex-col justify-between overflow-hidden rounded-xl bg-surface p-6 text-ink sm:min-h-[360px] sm:p-8 lg:p-10",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        className,
      )}
    >
      <Image
        src="/hero/sale-promo.webp"
        alt=""
        fill
        sizes="(min-width: 1024px) 30vw, 100vw"
        unoptimized /* pre-sized file; no Vercel image optimisation */
        className="-z-10 object-cover object-[72%_75%] transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] group-hover/promo:scale-[1.03] lg:object-center"
      />
      {/* Light wash keeps the copy readable where it overlaps the photo on narrow layouts. */}
      <span className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(250,248,245,.9),rgba(250,248,245,.5)_45%,transparent_70%)] lg:bg-[linear-gradient(180deg,rgba(250,248,245,.55),transparent_45%)]" />

      <div className="grid max-w-[60%] gap-3 lg:max-w-none">
        <span className="w-fit rounded-full bg-brand px-3 py-1 text-[11.5px] font-semibold tracking-[0.08em] text-white uppercase">
          Ofertat e sezonit
        </span>
        <h3 className="max-w-[11ch] text-[clamp(32px,4vw,60px)] leading-[0.95] font-bold tracking-[-0.04em]">
          Zbritje deri në <span className="text-brand">−50%</span>
        </h3>
        <p className="max-w-[30ch] text-[15px] leading-relaxed text-neutral-600 lg:max-w-[24ch]">
          Aksesorë për shtëpinë dhe kuzhinën me çmime të ulura, vetëm për pak
          kohë.
        </p>
      </div>

      <span className="mt-8 inline-flex h-12 w-fit items-center gap-2 rounded-full bg-brand px-6 text-[14px] font-semibold text-white transition-[gap,background-color] duration-300 group-hover/promo:gap-3 group-hover/promo:bg-brand-deep">
        Shiko ofertat
        <ArrowRight className="size-4" aria-hidden />
      </span>
    </Link>
  );
}
