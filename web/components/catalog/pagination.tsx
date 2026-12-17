import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

const BTN =
  "grid h-9 min-w-9 cursor-pointer place-items-center rounded-full px-2.5 text-[14px] sm:h-10 sm:min-w-10 sm:px-3 font-semibold tabular-nums transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:pointer-events-none disabled:opacity-40";

/** Page numbers to show: first, last, current ±1, with `null` for a gap ("…"). */
function pageItems(page: number, pages: number): (number | null)[] {
  const keep = new Set([1, pages, page - 1, page, page + 1]);
  const out: (number | null)[] = [];
  for (let p = 1; p <= pages; p++) {
    if (keep.has(p)) out.push(p);
    else if (out[out.length - 1] !== null) out.push(null);
  }
  return out;
}

/** Numbered pages (buttons: pages are client fetches, the URL keeps `?page=`). */
export function Pagination({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Faqet" className="mt-8 flex justify-center sm:mt-10">
      <ul className="flex items-center gap-1 rounded-full bg-white p-1 shadow-[inset_0_0_0_1px_rgba(26,26,26,.06)]">
        <li>
          <button
            type="button"
            onClick={() => onPage(page - 1)}
            disabled={page <= 1}
            aria-label="Faqja e mëparshme"
            className={cn(BTN, "px-0 text-ink hover:bg-black/5")}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
        </li>
        {pageItems(page, pages).map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} aria-hidden className="px-1 text-neutral-400">
              …
            </li>
          ) : (
            <li
              key={p}
              /* 360px phones: only first, current and last numbers; neighbours from sm up. */
              className={cn(
                Math.abs(p - page) === 1 && p !== 1 && p !== pages && "max-sm:hidden",
              )}
            >
              <button
                type="button"
                onClick={() => onPage(p)}
                aria-current={p === page ? "page" : undefined}
                aria-label={`Faqja ${p}`}
                className={cn(
                  BTN,
                  p === page
                    ? "bg-ink text-white"
                    : "text-neutral-600 hover:bg-black/5 hover:text-ink",
                )}
              >
                {p}
              </button>
            </li>
          ),
        )}
        <li>
          <button
            type="button"
            onClick={() => onPage(page + 1)}
            disabled={page >= pages}
            aria-label="Faqja tjetër"
            className={cn(BTN, "px-0 text-ink hover:bg-black/5")}
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </li>
      </ul>
    </nav>
  );
}
