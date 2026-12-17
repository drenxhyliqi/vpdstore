"use client";

import { ArrowRight, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { suggest, SUGGEST_MIN_CHARS } from "@/lib/api/browser";
import { ApiRequestError } from "@/lib/api/errors";
import { normalizeSearchText, QUERY_LIMITS } from "@/lib/api/query";
import { categoryHref, categoryPathBySlug } from "@/lib/category-path";
import type { SearchSuggestions } from "@/lib/products";
import type { NavCategory } from "@/lib/site";
import { cn } from "@/lib/utils";

import { SearchSuggestionsList, type SuggestionOption } from "./search-suggestions";

/** Wait this long after the last keystroke before asking the API (contract: ≥ 250 ms). */
const DEBOUNCE_MS = 300;
/** Recent answers, so backspacing to an earlier term needs no new request. */
const CACHE_LIMIT = 20;

const searchHref = (term: string) => `/kerko?q=${encodeURIComponent(term)}`;

/**
 * Header search with typeahead. Still a plain GET form to `/kerko`, so it works without JS.
 * Typing ≥ 2 characters asks `GET /search/suggest` (browser → FastAPI) after a 300 ms pause; a newer
 * term aborts the older request and a stale answer is never shown. No request on focus, no polling.
 * Keyboard: ↑ ↓ move through the options, Enter opens one (or searches), Esc closes.
 */
export function SearchForm({
  categories,
  className,
}: {
  categories: NavCategory[];
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const id = useId();
  const listId = `${id}-list`;
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ term: string; data: SearchSuggestions } | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  /** Only typing triggers requests (not focus, and not the value prefilled from the URL on /kerko). */
  const [typed, setTyped] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cache = useRef(new Map<string, SearchSuggestions>());
  const controller = useRef<AbortController | null>(null);

  const term = normalizeSearchText(value).slice(0, QUERY_LIMITS.q).trim();
  const enough = term.length >= SUGGEST_MIN_CHARS;

  // Debounced fetch for the current term; the cleanup cancels the timer and the request in flight.
  useEffect(() => {
    if (!typed || !enough) {
      controller.current?.abort();
      setLoading(false);
      return;
    }
    const cached = cache.current.get(term);
    if (cached) {
      controller.current?.abort();
      setResult({ term, data: cached });
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(async () => {
      controller.current?.abort();
      const ctrl = new AbortController();
      controller.current = ctrl;
      try {
        const data = await suggest(term, ctrl.signal);
        if (ctrl.signal.aborted) return;
        cache.current.set(term, data);
        if (cache.current.size > CACHE_LIMIT) {
          cache.current.delete(cache.current.keys().next().value as string);
        }
        setResult({ term, data });
      } catch (err) {
        if (err instanceof ApiRequestError && err.aborted) return;
        setResult({ term, data: { products: [], categories: [] } });
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [term, enough, typed]);

  useEffect(() => () => controller.current?.abort(), []);

  // On /kerko the box shows the current search (read from the URL, no useSearchParams needed here).
  useEffect(() => {
    if (pathname !== "/kerko") return;
    const q = new URLSearchParams(window.location.search).get("q");
    if (q !== null) {
      setValue(normalizeSearchText(q).slice(0, QUERY_LIMITS.q));
      setTyped(false);
    }
  }, [pathname]);

  // Close on navigation.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // While the next answer loads, the previous one stays on screen (no flicker between keystrokes).
  const shown = enough && result && (result.term === term || loading) ? result.data : null;

  const options = useMemo<SuggestionOption[]>(() => {
    if (!shown) return [];
    const products: SuggestionOption[] = shown.products.slice(0, 6).map((p) => ({
      kind: "product",
      key: `p-${p.id}`,
      href: `/produkti/${p.slug}`,
      product: p,
    }));
    const cats: SuggestionOption[] = shown.categories.flatMap((c) => {
      const path = categoryPathBySlug(categories, c.slug);
      return path
        ? [{ kind: "category" as const, key: `c-${c.slug}`, href: categoryHref(path), label: c.label }]
        : [];
    });
    return [
      ...products,
      ...cats,
      { kind: "all", key: "all", href: searchHref(term), label: term },
    ];
  }, [shown, categories, term]);

  useEffect(() => setActive(-1), [options]);

  const visible = open && enough && (options.length > 0 || loading);

  const go = (href: string) => {
    setOpen(false);
    inputRef.current?.blur();
    router.push(href);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const option = visible && active >= 0 ? options[active] : undefined;
    if (option) return go(option.href);
    if (term) go(searchHref(term));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (visible) {
        e.preventDefault();
        setOpen(false);
      }
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if (!enough || options.length === 0) return;
    e.preventDefault();
    if (!open) {
      setOpen(true);
      return;
    }
    const n = options.length;
    setActive((i) =>
      e.key === "ArrowDown" ? (i + 1 >= n ? -1 : i + 1) : i - 1 < -1 ? n - 1 : i - 1,
    );
  };

  return (
    <form
      ref={formRef}
      action="/kerko"
      role="search"
      onSubmit={onSubmit}
      onBlur={(e) => {
        if (!formRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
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
        ref={inputRef}
        id="q"
        name="q"
        type="search"
        placeholder="Kërko produkte, kategori…"
        maxLength={QUERY_LIMITS.q}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={listId}
        aria-activedescendant={visible && active >= 0 ? `${id}-opt-${active}` : undefined}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setTyped(true);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="h-full min-w-0 flex-1 bg-transparent px-3 text-[14px] text-ink outline-none placeholder:text-neutral-500 max-md:text-base [&::-webkit-search-cancel-button]:hidden"
      />
      <button
        type="submit"
        aria-label="Kërko"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-white transition-colors hover:bg-brand"
      >
        <ArrowRight className="size-4" aria-hidden />
      </button>

      <SearchSuggestionsList
        id={listId}
        optionId={(i) => `${id}-opt-${i}`}
        hidden={!visible}
        loading={loading && options.length === 0}
        options={options}
        active={active}
        onHover={setActive}
        onPick={go}
      />
    </form>
  );
}
