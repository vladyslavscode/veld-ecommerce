import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

import { CART_COOKIE, CART_COOKIE_MAX_AGE } from "@/config/cart";
import { REGION_COOKIE } from "@/config/regions";
import type { ErrorCode } from "@/contracts/api";
import { cartCookie, cartRequest, idempotencyKey } from "@/contracts/cart";
import { parseRegion } from "@/contracts/region";
import { cartId } from "@/domain/cart";
import { getDb } from "@/server/db/client";
import { changeCart, readCart } from "@/server/services/cart";

import { failure, success } from "../_lib/respond";

const STATUS: Partial<Record<ErrorCode, number>> = {
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  OUT_OF_STOCK: 409,
  LIMIT_EXCEEDED: 409,
  PROMO_INVALID: 422,
};

async function customer() {
  const jar = await cookies();
  const id = cartCookie.safeParse(jar.get(CART_COOKIE)?.value);
  return {
    jar,
    id: id.success ? cartId(id.data) : null,
    region: parseRegion(jar.get(REGION_COOKIE)?.value),
  };
}

/** A cross-site form or script cannot send this site's own origin. */
function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return origin !== null && URL.canParse(origin) && new URL(origin).host === host;
}

export async function GET(): Promise<Response> {
  const { id, region } = await customer();
  try {
    return success(await readCart(await getDb(), id, region, new Date()));
  } catch (error) {
    console.error("cart: read failed", error);
    return failure(500, "INTERNAL", "The cart could not be read.");
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  if (!sameOrigin(request)) return failure(403, "VALIDATION", "Requests must come from this site.");

  const key = idempotencyKey.safeParse(request.headers.get("idempotency-key"));
  const body = cartRequest.safeParse(await request.json().catch(() => null));
  if (!key.success || !body.success) {
    return failure(400, "VALIDATION", "Send an Idempotency-Key header and a valid cart change.");
  }

  const { jar, id, region } = await customer();
  try {
    const changed = await changeCart(await getDb(), {
      id,
      region,
      requestKey: key.data,
      version: body.data.version,
      action: body.data.action,
      now: new Date(),
    });
    if (!changed.ok) {
      const { code, message, view } = changed.error;
      return failure(STATUS[code] ?? 400, code, message, { cart: view });
    }
    jar.set(CART_COOKIE, changed.value.id, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: CART_COOKIE_MAX_AGE,
    });
    return success(changed.value.view);
  } catch (error) {
    console.error("cart: change failed", error);
    return failure(500, "INTERNAL", "The cart was not changed.");
  }
}
