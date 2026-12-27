import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";

import { CART_COOKIE } from "@/config/cart";
import { REGION_COOKIE } from "@/config/regions";
import { cartCookie, type CartView } from "@/contracts/cart";
import { parseRegion } from "@/contracts/region";
import { cartId } from "@/domain/cart";
import { CartContents } from "@/features/cart/cart-view";
import { RESERVATION_NOTE } from "@/features/cart/notes";
import { getDb } from "@/server/db/client";
import { errorText, log } from "@/server/observability/log";
import { readCart } from "@/server/services/cart";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

/** Sends the cart with the page, so it does not wait for script and a request. */
async function ServerCart() {
  const jar = await cookies();
  const id = cartCookie.safeParse(jar.get(CART_COOKIE)?.value);
  const region = parseRegion(jar.get(REGION_COOKIE)?.value);
  // A runtime prefetch has the cookies too; the database is for real requests only.
  await connection();
  let initial: CartView | undefined;
  try {
    initial = await readCart(await getDb(), id.success ? cartId(id.data) : null, region, new Date());
  } catch (error) {
    // The browser asks again and offers a retry if that fails too.
    log("error", "cart.page_read_failed", { error: errorText(error) });
  }
  return <CartContents initial={initial} />;
}

export default function CartPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="type-display text-40">Cart</h1>
      {/* In the static shell: it is readable while the cart is still on its way. */}
      <p className="mt-2 mb-4 text-ink-2">{RESERVATION_NOTE}</p>
      <Suspense
        fallback={
          <LoadingRegion label="Loading the cart">
            <Skeleton className="h-24 w-full" />
          </LoadingRegion>
        }
      >
        <ServerCart />
      </Suspense>
    </div>
  );
}
