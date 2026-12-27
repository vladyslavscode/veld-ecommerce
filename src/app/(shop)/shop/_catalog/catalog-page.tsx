import { cookies } from "next/headers";
import { Suspense } from "react";

import { REGION_COOKIE, REGION_LABELS } from "@/config/regions";
import { parseRegion } from "@/contracts/region";
import type { Category } from "@/domain/catalog";
import { REGION_CURRENCY } from "@/domain/tax";
import { CategoryNav } from "@/features/catalog/category-nav";
import { cellStyle, GRID } from "@/features/catalog/product-card";
import { ResultsRegion } from "@/features/catalog/providers";
import { ResultsBoundary } from "@/features/catalog/results-boundary";
import { Toolbar } from "@/features/catalog/toolbar";
import { catalogHref, loadCatalogState, stateFor } from "@/features/catalog/url-state";
import { cx } from "@/lib/cx";
import { HoldFirstPaint } from "@/ui/first-paint";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";

import { Results } from "./results";

type SearchParams = PageProps<"/shop">["searchParams"];

async function readState(searchParams: SearchParams, category: Category | undefined) {
  return stateFor(loadCatalogState(await searchParams), category);
}

async function Categories({ searchParams, category }: { searchParams: SearchParams; category?: Category | undefined }) {
  return <CategoryNav current={category} state={await readState(searchParams, category)} />;
}

async function Listing({ searchParams, category }: { searchParams: SearchParams; category?: Category | undefined }) {
  const state = await readState(searchParams, category);
  const region = parseRegion((await cookies()).get(REGION_COOKIE)?.value);

  return (
    <ResultsBoundary key={`${region}:${catalogHref(state, category)}`}>
      <Results
        state={state}
        category={category}
        currency={REGION_CURRENCY[region]}
        priceNote={REGION_LABELS[region].note}
      />
    </ResultsBoundary>
  );
}

function ListingSkeleton({ category }: { category?: Category | undefined }) {
  return (
    <LoadingRegion label="Loading products">
      <Skeleton className="h-6 w-40" />
      <div className={cx("mt-4", GRID)}>
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className={cellStyle(category ?? "lens")}>
            <Skeleton className="aspect-[4/3] w-full" />
            <Skeleton className="mt-3 h-6 w-3/4" />
            <Skeleton className="mt-2 h-20 w-1/2" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function CatalogPage({
  title,
  category,
  searchParams,
}: {
  title: string;
  category?: Category | undefined;
  searchParams: SearchParams;
}) {
  return (
    <>
      <HoldFirstPaint />
      <h1 className="type-display text-40">{title}</h1>
      <div className="mt-4">
        {/* The same links without the filters, so the fallback wraps like the real row. */}
        <Suspense fallback={<CategoryNav current={category} state={stateFor(loadCatalogState({}), category)} />}>
          <Categories searchParams={searchParams} category={category} />
        </Suspense>
      </div>
      <div className="mt-4">
        <Suspense fallback={<Skeleton className="h-[123px] w-full sm:h-[131px]" />}>
          <Toolbar category={category} />
        </Suspense>
      </div>
      <div className="mt-4 sm:mt-8">
        <ResultsRegion>
          <Suspense fallback={<ListingSkeleton category={category} />}>
            <Listing searchParams={searchParams} category={category} />
          </Suspense>
        </ResultsRegion>
      </div>
    </>
  );
}
