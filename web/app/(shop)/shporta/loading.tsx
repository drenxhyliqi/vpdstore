import {
  LoadingRegion,
  Skeleton,
  TwoColumnSkeleton,
} from "@/components/skeletons/skeleton";

export default function Loading() {
  return (
    <LoadingRegion label="Duke ngarkuar…" className="px-3 pt-2 sm:px-[5%]">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-4 mb-6 h-9 w-56 sm:h-10" />
      <TwoColumnSkeleton />
    </LoadingRegion>
  );
}
