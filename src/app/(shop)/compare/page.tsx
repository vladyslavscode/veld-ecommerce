import type { Metadata } from "next";
import { Suspense } from "react";

import { brand } from "@/config/brand";
import { MAX_COMPARED } from "@/domain/comparison";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";

import { Comparison } from "./comparison";

export const metadata: Metadata = {
  title: "Compare",
  description: `Put up to ${MAX_COMPARED} ${brand.name} bodies, lenses, backs, viewfinders or accessories side by side.`,
  alternates: { canonical: "/compare" },
};

export default function ComparePage({ searchParams }: PageProps<"/compare">) {
  return (
    <>
      <h1 className="type-display text-40">Compare</h1>
      <p className="mt-2 max-w-[66ch] text-ink-2">
        Up to {MAX_COMPARED} products of one category, side by side. The link in the address bar keeps the choice.
      </p>
      <div className="mt-6">
        <Suspense
          fallback={
            <LoadingRegion label="Loading the comparison">
              <Skeleton className="h-96 w-full" />
            </LoadingRegion>
          }
        >
          <Comparison searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
