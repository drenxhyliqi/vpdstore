import { ArrowRight, Search } from "lucide-react";

import { cn } from "@/lib/utils";

// Plain GET form so search works without JS; typeahead is added in Phase 2.
export function SearchForm({ className }: { className?: string }) {
  return (
    <form
      action="/kerko"
      role="search"
      className={cn(
        "group relative flex h-11 w-full items-center rounded-full bg-surface pr-1 pl-4 shadow-[inset_0_0_0_1px_rgba(26,26,26,.06)] transition-shadow focus-within:bg-white focus-within:shadow-[inset_0_0_0_1.5px_var(--color-ink)]",
        className,
      )}
    >
      <Search className="size-[18px] shrink-0 text-neutral-500" aria-hidden />
      <label htmlFor="q" className="sr-only">
        Kërko produkte
      </label>
      <input
        id="q"
        name="q"
        type="search"
        placeholder="Kërko produkte, kategori…"
        className="h-full min-w-0 flex-1 bg-transparent px-3 text-[14px] text-ink outline-none placeholder:text-neutral-500 max-md:text-base [&::-webkit-search-cancel-button]:hidden"
      />
      <button
        type="submit"
        aria-label="Kërko"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-white transition-colors hover:bg-brand"
      >
        <ArrowRight className="size-4" aria-hidden />
      </button>
    </form>
  );
}
