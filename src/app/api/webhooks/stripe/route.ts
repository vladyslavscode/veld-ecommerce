import { env } from "@/config/env";
import { getDb } from "@/server/db/client";
import { errorText, log } from "@/server/observability/log";
import { handlePaymentEvent, paymentProvider } from "@/server/services/payments";
import { parseEvent, verifySignature } from "@/server/services/stripe";

import { failure, success } from "../../_lib/respond";

/** Stripe's events. No origin or cookie: the signature over the raw body is the proof. */
export async function POST(request: Request): Promise<Response> {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return failure(404, "NOT_FOUND", "Stripe is not configured.");

  const payload = await request.text();
  const now = new Date();
  if (!verifySignature(payload, request.headers.get("stripe-signature"), secret, now)) {
    log("warn", "webhook.bad_signature");
    return failure(400, "VALIDATION", "The signature does not match.");
  }

  try {
    const event = parseEvent(payload);
    const outcome = event ? await handlePaymentEvent(await getDb(), paymentProvider(), event, now) : "ignored";
    return success({ outcome });
  } catch (error) {
    // Stripe delivers the event again after a failure.
    log("error", "webhook.failed", { error: errorText(error) });
    return failure(500, "INTERNAL", "The event was not processed.");
  }
}
