import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

import { BUY_NOW_COOKIE, CART_COOKIE, CART_COOKIE_MAX_AGE } from "@/config/cart";
import { REGION_COOKIE } from "@/config/regions";
import { cartCookie } from "@/contracts/cart";
import type { CheckoutSource } from "@/contracts/checkout";
import { parseRegion } from "@/contracts/region";
import { cartId } from "@/domain/cart";

export const cartCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
  maxAge: CART_COOKIE_MAX_AGE,
} as const;

/** Who is asking: their cart, or the one-item cart behind "Buy now", and region. */
export async function customer(source: CheckoutSource = "cart") {
  const jar = await cookies();
  const id = cartCookie.safeParse(jar.get(source === "cart" ? CART_COOKIE : BUY_NOW_COOKIE)?.value);
  return {
    jar,
    id: id.success ? cartId(id.data) : null,
    region: parseRegion(jar.get(REGION_COOKIE)?.value),
  };
}

/** A cross-site form or script cannot send this site's own origin. */
export function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return origin !== null && URL.canParse(origin) && new URL(origin).host === host;
}
