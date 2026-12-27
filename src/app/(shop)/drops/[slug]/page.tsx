import type { Metadata } from "next";
import { Suspense } from "react";

import { SEED_DROP_SLUGS } from "@/server/db/seed-data";
import { getDrops } from "@/server/services/catalog";
import { HoldFirstPaint } from "@/ui/first-paint";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";

import { DropView } from "./drop-view";

// Known slugs get their title and description into the prerendered <head>; the
// schedule itself is still read per request. From the seed, not the database:
// see the product page.
export function generateStaticParams() {
  return Object.values(SEED_DROP_SLUGS).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/drops/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const drop = (await getDrops()).find((item) => item.slug === slug);
  if (!drop) return {};
  return {
    title: `${drop.name} drop`,
    description: `${drop.name}: a run of ${drop.allocation}, limit ${drop.perCustomerLimit} per customer.`,
    alternates: { canonical: `/drops/${drop.slug}` },
  };
}

export default function DropPage({ params }: PageProps<"/drops/[slug]">) {
  return (
    <>
      <HoldFirstPaint />
      <Suspense
        fallback={
          <LoadingRegion label="Loading the drop">
            <div className="grid gap-8 lg:grid-cols-12">
              <Skeleton className="aspect-[4/3] w-full lg:col-span-7" />
              <div className="lg:col-span-5">
                <Skeleton className="h-10 w-3/4" />
                <Skeleton className="mt-4 h-64 w-full" />
              </div>
            </div>
          </LoadingRegion>
        }
      >
        <DropView params={params} />
      </Suspense>
    </>
  );
}
