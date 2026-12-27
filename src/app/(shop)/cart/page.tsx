import type { Metadata } from "next";
import { Suspense } from "react";

import { CartContents } from "@/features/cart/cart-view";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

export default function CartPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="type-display mb-4 text-40">Cart</h1>
      <Suspense
        fallback={
          <LoadingRegion label="Loading the cart">
            <Skeleton className="h-24 w-full" />
          </LoadingRegion>
        }
      >
        <CartContents />
      </Suspense>
    </div>
  );
}
