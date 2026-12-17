import { ChevronRight } from "lucide-react";
import Link from "next/link";

export type Crumb = { label: string; href?: string };

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Ku ndodheni">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13.5px] text-neutral-500">
        {items.map((c, i) => (
          <li key={`${i}:${c.label}`} className="flex items-center gap-1.5">
            {i > 0 && (
              <ChevronRight className="size-3.5 text-neutral-400" aria-hidden />
            )}
            {c.href ? (
              <Link href={c.href} className="transition-colors hover:text-ink">
                {c.label}
              </Link>
            ) : (
              <span
                aria-current="page"
                className="line-clamp-1 font-semibold text-ink"
              >
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
