import type { Metadata } from "next";
import { Suspense } from "react";

import { brand } from "@/config/brand";
import { SEED_PRODUCTS } from "@/server/db/seed-data";
import { getProduct } from "@/server/services/catalog";
import { HoldFirstPaint } from "@/ui/first-paint";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";

import { ProductView } from "./product-view";

// Known slugs get their title and description into the prerendered <head>. They
// come from the seed, not the database: `next dev` runs this in another process,
// and a local PGlite folder can be open in one only.
export function generateStaticParams() {
  return SEED_PRODUCTS.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/product/[slug]">): Promise<Metadata> {
  const entry = await getProduct((await params).slug);
  if (!entry) return {};
  return {
    title: entry.product.name,
    description: `${entry.product.name} for the ${brand.name} camera system. ${entry.product.specs
      .map((spec) => `${spec.label}: ${spec.value}`)
      .join(". ")}.`,
    alternates: { canonical: `/product/${entry.product.slug}` },
  };
}

export default function ProductPage({ params, searchParams }: PageProps<"/product/[slug]">) {
  return (
    <>
      <HoldFirstPaint />
      <Suspense
        fallback={
          <LoadingRegion label="Loading the product">
            <div className="grid gap-8 lg:grid-cols-12">
              <Skeleton className="aspect-[4/3] w-full lg:col-span-7" />
              <div className="lg:col-span-5">
                <Skeleton className="h-10 w-3/4" />
                <Skeleton className="mt-4 h-48 w-full" />
              </div>
            </div>
          </LoadingRegion>
        }
      >
        <ProductView params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
