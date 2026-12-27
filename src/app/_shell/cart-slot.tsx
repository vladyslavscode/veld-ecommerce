import { cookies } from "next/headers";
import { connection } from "next/server";

import { CART_COOKIE } from "@/config/cart";
import { cartCookie } from "@/contracts/cart";
import { cartId } from "@/domain/cart";
import { CartButton } from "@/features/cart/cart-button";
import { getDb } from "@/server/db/client";
import { errorText, log } from "@/server/observability/log";
import { countCartUnits } from "@/server/repositories/cart";

async function unitsInCart(): Promise<number> {
  const id = cartCookie.safeParse((await cookies()).get(CART_COOKIE)?.value);
  if (!id.success) return 0;
  // A runtime prefetch has the cookie too; the database is for real requests only.
  await connection();
  try {
    return await countCartUnits(await getDb(), cartId(id.data));
  } catch (error) {
    // The header works without a count; the cart itself reports failures.
    log("error", "header.cart_count_failed", { error: errorText(error) });
    return 0;
  }
}

/** Rendered per request; keep it inside Suspense. */
export async function CartSlot({ className }: { className: string }) {
  return <CartButton initialCount={await unitsInCart()} className={className} />;
}
