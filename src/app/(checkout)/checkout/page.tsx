import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { CheckoutForm } from "@/features/checkout/checkout-form";
import { getDb } from "@/server/db/client";
import { findCart } from "@/server/repositories/cart";
import { viewCart } from "@/server/services/cart";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";

import { customer } from "../../api/_lib/request";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

async function Checkout({ searchParams }: { searchParams: PageProps<"/checkout">["searchParams"] }) {
  const source = (await searchParams).buy === "1" ? "buy_now" : "cart";
  const { id, region } = await customer(source);
  await connection();
  const db = await getDb();
  const view = await viewCart(db, id ? await findCart(db, id) : null, region, new Date());
  // A changed region or cart starts the form over; typed fields come back from the session.
  return (
    <CheckoutForm key={`${source}:${region}:${view.version}`} source={source} region={region} initial={view} />
  );
}

export default function CheckoutPage({ searchParams }: PageProps<"/checkout">) {
  return (
    <>
      <h1 className="type-display mb-6 text-40">Checkout</h1>
      <Suspense
        fallback={
          <LoadingRegion label="Loading checkout">
            <Skeleton className="h-48 w-full" />
          </LoadingRegion>
        }
      >
        <Checkout searchParams={searchParams} />
      </Suspense>
    </>
  );
}
