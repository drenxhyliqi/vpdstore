"use client";

import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { centsToEuroInput, parseEuroInput } from "@/lib/format";
import type { ListingFilters } from "@/lib/listing-state";
import { cn } from "@/lib/utils";

type Patch = Partial<Omit<ListingFilters, "page" | "sort">>;

const INPUT =
  "h-11 w-full min-w-0 rounded-full bg-surface pr-8 pl-4 text-[14px] text-ink tabular-nums shadow-[inset_0_0_0_1px_rgba(26,26,26,.06)] outline-none placeholder:text-neutral-400 focus:bg-white focus:shadow-[inset_0_0_0_1.5px_var(--color-ink)] aria-invalid:shadow-[inset_0_0_0_1.5px_var(--color-brand-deep)] max-md:text-base";

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] px-3 text-[14px] font-semibold text-ink transition-colors hover:bg-black/5">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-[18px] shrink-0 cursor-pointer accent-[var(--color-brand)]"
      />
      {label}
    </label>
  );
}

/**
 * Price range (typed in euros with a comma, applied with the button), "on sale" and "in stock".
 * Every change goes up through `onChange`; the listing fetches from the API and updates the URL.
 */
export function FiltersPanel({
  filters,
  showOnSale,
  onChange,
  onClear,
  canClear,
  className,
  headerClassName,
}: {
  filters: ListingFilters;
  showOnSale: boolean;
  onChange: (patch: Patch) => void;
  onClear: () => void;
  canClear: boolean;
  className?: string;
  /** Extra header padding, e.g. room for the sheet's close button. */
  headerClassName?: string;
}) {
  const id = useId();
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Show the applied range (also after "Pastro" or a URL with min/max).
  useEffect(() => {
    setMin(filters.minCents === null ? "" : centsToEuroInput(filters.minCents));
    setMax(filters.maxCents === null ? "" : centsToEuroInput(filters.maxCents));
    setError(null);
  }, [filters.minCents, filters.maxCents]);

  const applyPrice = (e: React.FormEvent) => {
    e.preventDefault();
    const minCents = min.trim() ? parseEuroInput(min) : null;
    const maxCents = max.trim() ? parseEuroInput(max) : null;
    if ((min.trim() && minCents === null) || (max.trim() && maxCents === null)) {
      setError("Shkruani një çmim të vlefshëm, p.sh. 12,50.");
      return;
    }
    if (minCents !== null && maxCents !== null && minCents > maxCents) {
      setError("Çmimi “Nga” duhet të jetë më i vogël se “Deri”.");
      return;
    }
    setError(null);
    onChange({ minCents, maxCents });
  };

  return (
    <div className={cn("grid content-start gap-5", className)}>
      <div className={cn("flex min-h-8 items-center justify-between gap-3 px-3", headerClassName)}>
        <h2 className="text-[13px] font-semibold tracking-[0.08em] text-ink uppercase">
          Filtrat
        </h2>
        {canClear && (
          <button
            type="button"
            onClick={onClear}
            className="cursor-pointer text-[13px] font-semibold text-neutral-500 underline-offset-4 hover:text-brand hover:underline"
          >
            Pastro filtrat
          </button>
        )}
      </div>

      <form
        onSubmit={applyPrice}
        noValidate
        aria-labelledby={`${id}-price`}
        className="grid gap-3 border-t border-black/[.06] px-3 pt-5"
      >
        <p
          id={`${id}-price`}
          className="text-[12px] font-semibold tracking-[0.08em] text-neutral-500 uppercase"
        >
          Çmimi
        </p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["min", "Nga", min, setMin],
              ["max", "Deri", max, setMax],
            ] as const
          ).map(([key, label, value, set]) => (
            <div key={key} className="grid gap-1.5">
              <label
                htmlFor={`${id}-${key}`}
                className="text-[12.5px] font-medium text-neutral-500"
              >
                {label}
              </label>
              <span className="relative">
                <input
                  id={`${id}-${key}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  maxLength={12}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${id}-error` : undefined}
                  className={INPUT}
                />
                <span
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[13px] text-neutral-400"
                >
                  €
                </span>
              </span>
            </div>
          ))}
        </div>
        {error && (
          <p id={`${id}-error`} role="alert" className="text-[13px] text-brand-deep">
            {error}
          </p>
        )}
        <Button type="submit" variant="ink" className="w-full">
          Apliko çmimin
        </Button>
      </form>

      <div className="grid gap-1 border-t border-black/[.06] pt-4">
        <p className="px-3 pb-1 text-[12px] font-semibold tracking-[0.08em] text-neutral-500 uppercase">
          Disponueshmëria
        </p>
        {showOnSale && (
          <Toggle
            label="Vetëm me zbritje"
            checked={filters.onSale}
            onChange={(onSale) => onChange({ onSale })}
          />
        )}
        <Toggle
          label="Vetëm në stok"
          checked={filters.inStock}
          onChange={(inStock) => onChange({ inStock })}
        />
      </div>
    </div>
  );
}
