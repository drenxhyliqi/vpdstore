"use client";

import { ArrowDownUp, ChevronDown } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ApiProductSort } from "@/lib/api/types";
import { cn } from "@/lib/utils";

export const SORT_LABELS: Record<ApiProductSort, string> = {
  relevance: "Më të përshtatshmet",
  newest: "Më të rejat",
  price_asc: "Çmimi më i ulët",
  price_desc: "Çmimi më i lartë",
  best_selling: "Më të shiturat",
  discount: "Zbritja më e madhe",
};

/** Corbel-style dropdown (outline pill trigger, radio rows with a red check). */
export function SortMenu({
  value,
  options,
  onChange,
}: {
  value: ApiProductSort;
  options: readonly ApiProductSort[];
  onChange: (sort: ApiProductSort) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Rendit sipas: ${SORT_LABELS[value]}`}
        className={cn(
          buttonVariants({ variant: "outline" }),
          "group/sort min-w-0 gap-2 bg-white px-3.5 sm:px-4",
        )}
      >
        <ArrowDownUp className="size-4 text-neutral-500" aria-hidden />
        <span className="hidden text-neutral-500 sm:inline">Rendit:</span>
        <span className="truncate">{SORT_LABELS[value]}</span>
        <ChevronDown
          className="size-4 text-neutral-400 transition-transform duration-300 group-aria-expanded/sort:rotate-180"
          aria-hidden
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="min-w-[240px]">
        <DropdownMenuRadioGroup
          aria-label="Rendit sipas"
          value={value}
          onValueChange={(v: ApiProductSort) => onChange(v)}
        >
          {options.map((s) => (
            <DropdownMenuRadioItem key={s} value={s} closeOnClick>
              {SORT_LABELS[s]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
