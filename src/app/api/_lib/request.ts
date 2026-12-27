import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

import { BUY_NOW_COOKIE, CART_COOKIE, CART_COOKIE_MAX_AGE } from "@/config/cart";
import { REGION_COOKIE } from "@/config/regions";
import { cartCookie } from "@/contracts/cart";
import type { CheckoutSource } from "@/contracts/checkout";
import { parseRegion } from "@/contracts/region";
import { env } from "@/config/env";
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
  if (origin === null || !URL.canParse(origin)) return false;
  // A configured origin does not depend on headers a proxy might pass through.
  if (env.APP_ORIGIN) return new URL(origin).origin === new URL(env.APP_ORIGIN).origin;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return new URL(origin).host === host;
}

/**
 * The address the hosting proxy saw. The last `x-forwarded-for` entry is the one
 * the nearest proxy added; earlier ones are whatever the client claimed.
 */
export function clientAddress(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return request.headers.get("x-real-ip") ?? (forwarded || "unknown");
}
