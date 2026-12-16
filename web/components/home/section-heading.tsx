import Link from "next/link";

/** Shared homepage section header: uppercase title left, underlined "Shiko më shumë" right. */
export function SectionHeading({ id, title, href }: { id: string; title: string; href: string }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4 sm:mb-6">
      <h2 id={id} className="text-[clamp(20px,2vw,26px)] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
        {title}
      </h2>
      <Link
        href={href}
        className="shrink-0 text-[14px] font-semibold whitespace-nowrap text-ink underline decoration-black/25 decoration-2 underline-offset-[6px] transition-colors hover:text-brand hover:decoration-brand"
      >
        Shiko më shumë
      </Link>
    </div>
  );
}
