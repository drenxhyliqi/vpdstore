"use client";

import { Minus, Plus } from "lucide-react";

import { cn } from "@/lib/utils";

export function QtyStepper({
  qty,
  max,
  onChange,
  size = "md",
  label = "Sasia",
}: {
  qty: number;
  max: number;
  onChange: (qty: number) => void;
  size?: "sm" | "md" | "lg";
  label?: string;
}) {
  const h = size === "sm" ? "h-9" : size === "lg" ? "h-12" : "h-11";
  const w = size === "sm" ? "w-8" : "w-10";
  const btn = cn(
    "grid h-full cursor-pointer place-items-center rounded-full transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35",
    w,
  );
  return (
    <div
      className={cn("inline-flex items-center rounded-full bg-surface p-1", h)}
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        className={btn}
        onClick={() => onChange(qty - 1)}
        disabled={qty <= 1}
        aria-label="Ul sasinë"
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <output
        className="w-8 text-center text-[15px] font-semibold tabular-nums"
        aria-live="polite"
      >
        {qty}
      </output>
      <button
        type="button"
        className={btn}
        onClick={() => onChange(qty + 1)}
        disabled={qty >= max}
        aria-label="Rrit sasinë"
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
