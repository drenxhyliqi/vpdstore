import {
  LoadingRegion,
  ProductGridSkeleton,
  Skeleton,
} from "@/components/skeletons/skeleton";

/** Product page skeleton: gallery left, buy box right, same grid as the real page. */
export default function ProductLoading() {
  return (
    <LoadingRegion
      label="Duke ngarkuar produktin…"
      className="px-3 pt-2 pb-24 sm:px-[5%]"
    >
      <Skeleton className="h-4 w-56" />
      <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-12 xl:gap-16">
        <div className="grid gap-3 lg:grid-cols-[148px_minmax(0,1fr)] lg:gap-4">
          <div className="order-2 flex gap-3 lg:order-1 lg:flex-col">
            {[0, 1, 2].map((i) => (
              <Skeleton
                key={i}
                className="aspect-[4/5] w-20 rounded-xl sm:w-24 lg:w-full"
              />
            ))}
          </div>
          <Skeleton className="order-1 aspect-[4/5] w-full rounded-xl lg:order-2" />
        </div>
        <div className="grid content-start gap-5">
          <Skeleton className="h-9 w-[85%] sm:h-11" />
          <Skeleton className="h-9 w-[55%] sm:h-11" />
          <Skeleton className="h-4 w-[90%]" />
          <Skeleton className="h-4 w-[70%]" />
          <Skeleton className="mt-2 h-9 w-40" />
          <Skeleton className="h-4 w-48" />
          <div className="flex gap-3">
            <Skeleton className="h-12 w-28 rounded-full" />
            <Skeleton className="h-12 flex-1 rounded-full sm:max-w-[200px]" />
            <Skeleton className="h-12 w-28 rounded-full" />
          </div>
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </div>
      <div className="mt-12 sm:mt-16">
        <ProductGridSkeleton count={6} />
      </div>
    </LoadingRegion>
  );
}
