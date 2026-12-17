import { cn } from "@/lib/utils";

/** Grey shimmer block. Decorative: the loading region carries the label for screen readers. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("skeleton block rounded-md", className)} />
  );
}

const CARD =
  "rounded-xl bg-white shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)]";

/** Placeholder product cards (image, two name lines, price) for client-fetched product grids. */
export function ProductCardsSkeleton({ count = 8 }: { count?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className={cn(CARD, "overflow-hidden")}>
      <Skeleton className="aspect-[4/5] w-full rounded-none" />
      <div className="grid gap-2 px-3.5 pt-3 pb-4 sm:px-4">
        <Skeleton className="h-4 w-[85%]" />
        <Skeleton className="h-4 w-[55%]" />
        <Skeleton className="mt-2 h-5 w-[40%]" />
      </div>
    </div>
  ));
}

/** Cart / checkout two-column layout (list or form on the left, summary on the right). */
export function TwoColumnSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8">
      <div className={cn(CARD, "grid gap-5 p-4 sm:p-6")}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex gap-4">
            <Skeleton className="size-20 shrink-0 rounded-lg sm:size-24" />
            <div className="grid flex-1 content-start gap-2.5 pt-1">
              <Skeleton className="h-4 w-[70%]" />
              <Skeleton className="h-4 w-[40%]" />
              <Skeleton className="mt-3 h-9 w-28 rounded-full" />
            </div>
          </div>
        ))}
      </div>
      <div className={cn(CARD, "grid gap-4 p-6")}>
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-7 w-full" />
        <Skeleton className="h-13 w-full rounded-full" />
      </div>
    </div>
  );
}
