import type { NextRequest } from "next/server";

import { CART_COOKIE } from "@/config/cart";
import type { ErrorCode } from "@/contracts/api";
import { cartRequest, idempotencyKey } from "@/contracts/cart";
import { getDb } from "@/server/db/client";
import { changeCart, readCart } from "@/server/services/cart";

import { cartCookieOptions, customer, sameOrigin } from "../_lib/request";
import { limited } from "../_lib/limit";
import { crash, failure, success } from "../_lib/respond";

const STATUS: Partial<Record<ErrorCode, number>> = {
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  OUT_OF_STOCK: 409,
  LIMIT_EXCEEDED: 409,
  PROMO_INVALID: 422,
};

export async function GET(): Promise<Response> {
  const { id, region } = await customer();
  try {
    return success(await readCart(await getDb(), id, region, new Date()));
  } catch (error) {
    return crash("cart.read_failed", error, "The cart could not be read.");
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
  const { action } = body.data;
  const refused =
    (await limited(request, "cartChange")) ??
    (id === null ? await limited(request, "newCart") : null) ??
    (action.type === "promo" && action.code !== null ? await limited(request, "promo") : null);
  if (refused) return refused;

  try {
    const changed = await changeCart(await getDb(), {
      id,
      region,
      requestKey: key.data,
      version: body.data.version,
      action,
      now: new Date(),
    });
    if (!changed.ok) {
      const { code, message, view } = changed.error;
      return failure(STATUS[code] ?? 400, code, message, { cart: view });
    }
    jar.set(CART_COOKIE, changed.value.id, cartCookieOptions);
    return success(changed.value.view);
  } catch (error) {
    return crash("cart.change_failed", error, "The cart was not changed.");
  }
}
