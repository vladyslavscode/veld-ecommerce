import type { NextRequest } from "next/server";

import { demoRequest } from "@/contracts/checkout";
import { getDb } from "@/server/db/client";
import { findOrderByToken } from "@/server/repositories/order";
import { demoProvider, handlePaymentEvent, isDemo } from "@/server/services/payments";

import { sameOrigin } from "../../_lib/request";
import { limited } from "../../_lib/limit";
import { crash, failure, success } from "../../_lib/respond";

/** Stands in for the provider's webhook when no Stripe keys are set. */
export async function POST(request: NextRequest): Promise<Response> {
  if (!isDemo()) return failure(404, "NOT_FOUND", "Demo payments are off.");
  if (!sameOrigin(request)) return failure(403, "VALIDATION", "Requests must come from this site.");
  const refused = await limited(request, "demoPayment");
  if (refused) return refused;
  const body = demoRequest.safeParse(await request.json().catch(() => null));
  if (!body.success) return failure(400, "VALIDATION", "Send an order and an outcome.");

  try {
    const db = await getDb();
    const order = await findOrderByToken(db, body.data.token);
    if (!order?.paymentId) return failure(404, "NOT_FOUND", "No such payment.");

    // As a cancelled payment at Stripe: a replaced attempt cannot be paid any more.
    if (order.status === "failed") return failure(409, "RESERVATION_EXPIRED", "This payment attempt is closed.");

    const approved = body.data.outcome === "approve";
    await handlePaymentEvent(
      db,
      demoProvider,
      {
        id: `demo_${order.paymentId}_${body.data.outcome}`,
        type: approved ? "succeeded" : "failed",
        paymentId: order.paymentId,
        amount: order.snapshot.total.amount,
        currency: order.snapshot.total.currency,
      },
      new Date(),
    );
    if (!approved) return failure(402, "PAYMENT_FAILED", "The demo payment was declined.");
    return success({ token: order.publicToken });
  } catch (error) {
    return crash("checkout.demo_failed", error, "The payment was not processed.");
  }
}
