import { ArrowRight, Sofa, Waves } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import type { PromoBanner as Promo } from "@/lib/promos";
import { cn } from "@/lib/utils";

const ICONS = { waves: Waves, sofa: Sofa } as const;

const TONES = {
  ink: {
    box: "bg-[radial-gradient(70%_90%_at_85%_60%,rgba(225,18,24,.45),transparent_65%),linear-gradient(135deg,#232323,#0e0e0e)] text-white",
    eyebrow: "text-[#ff5a5f]",
    text: "text-white/75",
    icon: "text-white/[.09]",
  },
  light: {
    box: "bg-[radial-gradient(70%_90%_at_85%_60%,rgba(225,18,24,.14),transparent_65%),linear-gradient(135deg,#ffffff,#ececec)] text-ink",
    eyebrow: "text-brand",
    text: "text-neutral-600",
    icon: "text-brand/[.12]",
  },
} as const;

export function PromoBanner({ promo }: { promo: Promo }) {
  const t = TONES[promo.tone];
  const Icon = ICONS[promo.icon];
  const onPhoto = promo.imageUrl !== null;
  const darkPhoto = onPhoto && promo.tone === "ink";

  return (
    <Link
      href={promo.cta.href}
      className={cn(
        "group/promo relative isolate flex aspect-[2/1] min-h-[220px] w-full min-w-0 items-center overflow-hidden rounded-xl shadow-[0_24px_50px_-30px_rgba(20,20,20,.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        onPhoto
          ? darkPhoto
            ? "bg-ink text-white"
            : "bg-surface text-ink"
          : t.box,
      )}
    >
      {onPhoto ? (
        <>
          <Image
            src={promo.imageUrl!}
            alt=""
            fill
            sizes="(min-width: 768px) 45vw, 100vw"
            unoptimized /* pre-sized file; no Vercel image optimisation */
            style={{ objectPosition: promo.focus ?? "center" }}
            className="-z-10 object-cover transition-transform duration-700 group-hover/promo:scale-[1.03]"
          />
          {/* Left-side shade keeps the copy readable: dark for busy photos, light for pale walls. */}
          <span
            className={cn(
              "absolute inset-0 -z-10",
              darkPhoto
                ? "bg-[linear-gradient(90deg,rgba(0,0,0,.72),rgba(0,0,0,.35)_50%,transparent_80%)]"
                : "bg-[linear-gradient(90deg,rgba(250,248,245,.85),rgba(250,248,245,.4)_45%,transparent_70%)]",
            )}
          />
        </>
      ) : (
        <Icon
          aria-hidden
          strokeWidth={1}
          className={cn(
            "absolute top-1/2 right-[4%] -z-10 size-[70%] -translate-y-1/2 transition-transform duration-700 group-hover/promo:scale-105 group-hover/promo:-rotate-3",
            t.icon,
          )}
        />
      )}

      <div className="grid max-w-[62%] gap-2 px-[6%] sm:gap-3">
        <p
          className={cn(
            "text-[13px] font-semibold sm:text-[15px]",
            onPhoto ? (darkPhoto ? "text-white/85" : "text-brand") : t.eyebrow,
          )}
        >
          {promo.eyebrow}
        </p>
        <h3 className="text-[clamp(26px,3.4vw,52px)] leading-[1.02] font-bold tracking-[-0.035em] text-balance">
          {promo.title}
        </h3>
        <p
          className={cn(
            "text-[14px] leading-relaxed sm:text-[16px]",
            onPhoto
              ? darkPhoto
                ? "text-white/80"
                : "text-neutral-600"
              : t.text,
          )}
        >
          {promo.text}
        </p>
        <span className="mt-2 inline-flex h-11 w-fit items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-white transition-[gap,background-color] duration-300 group-hover/promo:gap-3 group-hover/promo:bg-brand-deep sm:mt-3 sm:h-12 sm:px-6">
          {promo.cta.label}
          <ArrowRight className="size-4" aria-hidden />
        </span>
      </div>
    </Link>
  );
}
