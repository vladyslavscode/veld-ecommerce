import { LoadingRegion, Skeleton } from "@/ui/skeleton";

export default function Loading() {
  return (
    <LoadingRegion label="Loading the page">
      <Skeleton className="h-10 w-2/3 max-w-md" />
      <Skeleton className="mt-6 h-64 w-full" />
    </LoadingRegion>
  );
}
