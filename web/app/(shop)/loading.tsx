import {
  LoadingRegion,
  ProductGridSkeleton,
  Skeleton,
} from "@/components/skeletons/skeleton";

// Shown only while navigating to a page that isn't ready yet (static, no server work).
export default function ShopLoading() {
  return (
    <LoadingRegion label="Duke ngarkuar…" className="px-3 sm:px-[5%]">
      <Skeleton className="aspect-[40/21] w-full rounded-xl md:aspect-[80/21]" />
      <div className="mt-10 sm:mt-14">
        <ProductGridSkeleton />
      </div>
    </LoadingRegion>
  );
}
