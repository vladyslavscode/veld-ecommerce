import type { Metadata } from "next";
import { Suspense } from "react";

import { HoldFirstPaint } from "@/ui/first-paint";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";

import { Configurator } from "./configurator";

export const metadata: Metadata = { title: "Configure", robots: { index: false } };

export default function ConfigurePage({ searchParams }: PageProps<"/configure">) {
  return (
    <>
      <HoldFirstPaint />
      <h1 className="type-display text-40">Configure</h1>
      <p className="mt-2 max-w-[66ch] text-ink-2">
        Body, lens and back make a camera, and 5% comes off those three. Parts that do not work together say why.
      </p>
      <div className="mt-6">
        <Suspense
          fallback={
            <LoadingRegion label="Loading the configurator">
              <div className="grid gap-8 lg:grid-cols-12">
                <Skeleton className="aspect-[4/3] w-full lg:col-span-7" />
                <Skeleton className="h-96 w-full lg:col-span-5" />
              </div>
            </LoadingRegion>
          }
        >
          <Configurator searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
