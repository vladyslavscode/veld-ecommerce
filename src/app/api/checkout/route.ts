import type { NextRequest } from "next/server";

import type { ErrorCode } from "@/contracts/api";
import { idempotencyKey } from "@/contracts/cart";
import { addressFor, checkoutSource, startRequest } from "@/contracts/checkout";
import { getDb } from "@/server/db/client";
import { errorText, log } from "@/server/observability/log";
import { findCart } from "@/server/repositories/cart";
import { viewCart } from "@/server/services/cart";
import { destinationOf, startCheckout } from "@/server/services/checkout";
import { paymentProvider } from "@/server/services/payments";

import { customer, sameOrigin } from "../_lib/request";
import { failure, success } from "../_lib/respond";

const STATUS: Partial<Record<ErrorCode, number>> = {
  NOT_FOUND: 409,
  VERSION_CONFLICT: 409,
  OUT_OF_STOCK: 409,
  LIMIT_EXCEEDED: 409,
  INCOMPATIBLE_BUILD: 409,
  PRICE_CHANGED: 409,
  RESERVATION_EXPIRED: 409,
  PAYMENT_FAILED: 502,
  INTERNAL: 500,
};

/** The order summary for where it will be sent: tax needs the state or country. */
export async function GET(request: NextRequest): Promise<Response> {
  const query = request.nextUrl.searchParams;
  const source = checkoutSource.safeParse(query.get("source"));
  const { id, region } = await customer(source.success ? source.data : "cart");

  // An unknown state or country means the tax is still pending.
  const parsed = addressFor(region).shape;
  const state = "state" in parsed ? parsed.state.safeParse(query.get("state")) : undefined;
  const country = parsed.country.safeParse(query.get("country"));
  const destination = destinationOf(region, {
    ...(state?.success && { state: state.data }),
    ...(country.success && { country: country.data }),
  });

  try {
    const db = await getDb();
    const cart = id ? await findCart(db, id) : null;
    return success(await viewCart(db, cart, region, new Date(), destination));
  } catch (error) {
    log("error", "checkout.summary_failed", { error: errorText(error) });
    return failure(500, "INTERNAL", "The order could not be priced.");
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  if (!sameOrigin(request)) return failure(403, "VALIDATION", "Requests must come from this site.");

  const key = idempotencyKey.safeParse(request.headers.get("idempotency-key"));
  const body = startRequest.safeParse(await request.json().catch(() => null));
  if (!key.success || !body.success) {
    return failure(400, "VALIDATION", "Send an Idempotency-Key header and a valid checkout.");
  }

  const { id, region } = await customer(body.data.source);
  const address = addressFor(region).safeParse(body.data.address);
  if (!address.success) return failure(400, "VALIDATION", "The address is not complete.");
  const { line2, ...rest } = address.data;

  try {
    const started = await startCheckout(await getDb(), paymentProvider(), {
      cartId: id,
      region,
      key: key.data,
      version: body.data.version,
      email: body.data.email,
      address: { ...rest, ...(line2 && { line2 }) },
      expectedTotal: body.data.expectedTotal,
      now: new Date(),
    });
    if (!started.ok) {
      const { code, message, details } = started.error;
      return failure(STATUS[code] ?? 400, code, message, details);
    }
    return success(started.value);
  } catch (error) {
    log("error", "checkout.failed", { error: errorText(error) });
    return failure(500, "INTERNAL", "Checkout did not start. Nothing was charged.");
  }
}
