import { cn } from "@/lib/utils";

/** Grey shimmer block. Decorative: the loading region carries the label for screen readers. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("skeleton block rounded-md", className)} />
  );
}

const CARD =
  "rounded-xl bg-white shadow-[0_18px_40px_-30px_rgba(20,20,20,.35),inset_0_0_0_1px_rgba(26,26,26,.06)]";

/** Same box as ProductCard: 4:5 image, two title lines, price. */
export function ProductCardSkeleton() {
  return (
    <div className={cn(CARD, "flex flex-col overflow-hidden")}>
      <Skeleton className="aspect-[4/5] rounded-none" />
      <div className="grid gap-2 p-3 sm:p-4">
        <Skeleton className="h-3.5 w-[90%]" />
        <Skeleton className="h-3.5 w-[60%]" />
        <Skeleton className="mt-2 h-5 w-[45%]" />
      </div>
    </div>
  );
}

/** Section heading + product grid, matching the homepage/related grids. */
export function ProductGridSkeleton({
  count = 12,
  heading = true,
}: {
  count?: number;
  heading?: boolean;
}) {
  return (
    <div>
      {heading && (
        <div className="mb-4 flex items-end justify-between sm:mb-6">
          <Skeleton className="h-6 w-44 sm:h-7 sm:w-56" />
          <Skeleton className="h-4 w-24" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-6 lg:gap-5">
        {Array.from({ length: count }, (_, i) => (
          // Phones show fewer placeholders so the skeleton isn't a long scroll.
          <div key={i} className={i >= 4 ? "hidden md:block" : undefined}>
            <ProductCardSkeleton />
          </div>
        ))}
      </div>
    </div>
  );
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

/** Red sweep under the header while the next page loads. */
export function RouteProgress() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] overflow-hidden"
    >
      <div className="route-progress h-full w-full origin-left animate-[route-progress_1.1s_ease-in-out_infinite] bg-brand" />
    </div>
  );
}

/** Wrapper that announces loading to screen readers once. */
export function LoadingRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <main aria-busy="true" className={className}>
      <span className="sr-only" role="status">
        {label}
      </span>
      <RouteProgress />
      {children}
    </main>
  );
}
