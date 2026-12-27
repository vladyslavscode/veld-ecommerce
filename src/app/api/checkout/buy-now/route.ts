import type { NextRequest } from "next/server";

import { BUY_NOW_COOKIE } from "@/config/cart";
import { sku } from "@/domain/catalog";
import { getDb } from "@/server/db/client";
import { createBuyNowCart } from "@/server/services/checkout";

import { cartCookieOptions, customer, sameOrigin } from "../../_lib/request";
import { limited } from "../../_lib/limit";
import { crash, failure } from "../../_lib/respond";

// A plain form post, so the product page ships no script for it.
export async function POST(request: NextRequest): Promise<Response> {
  if (!sameOrigin(request)) return failure(403, "VALIDATION", "Requests must come from this site.");
  const refused = await limited(request, "buyNow");
  if (refused) return refused;
  const value = (await request.formData().catch(() => null))?.get("sku");
  if (typeof value !== "string" || value.length === 0 || value.length > 40) {
    return failure(400, "VALIDATION", "Choose an item.");
  }

  const { jar, region } = await customer();
  try {
    const id = await createBuyNowCart(await getDb(), sku(value), region, new Date());
    if (!id) return failure(404, "NOT_FOUND", "This item is not sold.");
    jar.set(BUY_NOW_COOKIE, id, cartCookieOptions);
  } catch (error) {
    return crash("checkout.buy_now_failed", error, "Buy now did not work. Add the item to the cart instead.");
  }
  return new Response(null, { status: 303, headers: { Location: "/checkout?buy=1" } });
}
