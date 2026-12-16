"use client";

import { Check } from "lucide-react";

import { CHECKOUT_STEPS } from "@/lib/checkout";
import { cn } from "@/lib/utils";

/** 1 — 2 — 3 progress. Finished steps are clickable to go back; future steps are not. */
export function StepIndicator({
  current,
  onGo,
}: {
  current: number;
  onGo: (step: number) => void;
}) {
  return (
    <ol className="flex items-center" aria-label="Hapat e porosisë">
      {CHECKOUT_STEPS.map((step, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li
            key={step.id}
            className={cn(
              "flex items-center",
              i < CHECKOUT_STEPS.length - 1 && "flex-1",
            )}
          >
            <button
              type="button"
              onClick={() => done && onGo(i)}
              disabled={!done}
              aria-current={active ? "step" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-2.5 rounded-full text-left disabled:cursor-default",
                done && "cursor-pointer",
              )}
            >
              <span
                className={cn(
                  "grid size-9 place-items-center rounded-full text-[14px] font-bold transition-colors duration-300",
                  done && "bg-brand text-white",
                  active &&
                    "bg-ink text-white shadow-[0_0_0_4px_rgba(26,26,26,.1)]",
                  !done &&
                    !active &&
                    "bg-white text-neutral-400 shadow-[inset_0_0_0_1.5px_rgba(26,26,26,.12)]",
                )}
              >
                {done ? (
                  <Check className="size-4" strokeWidth={3} aria-hidden />
                ) : (
                  i + 1
                )}
              </span>
              <span
                className={cn(
                  "text-[14px] font-semibold",
                  active ? "text-ink" : done ? "text-ink" : "text-neutral-400",
                  // Phones: only the active step shows its label.
                  !active && "hidden sm:inline",
                )}
              >
                {step.label}
                <span className="sr-only">{done ? " (e përfunduar)" : ""}</span>
              </span>
            </button>
            {i < CHECKOUT_STEPS.length - 1 && (
              <span
                aria-hidden
                className="mx-3 h-[2px] flex-1 overflow-hidden rounded-full bg-black/[.08]"
              >
                <span
                  className="block h-full bg-brand transition-[width] duration-500 ease-out"
                  style={{ width: done ? "100%" : "0%" }}
                />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
