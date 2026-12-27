import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { orderId } from "@/domain/order";

import type { PaymentEvent, PaymentProvider } from "./payments";

// Stripe's REST API and webhook signature, without the SDK.

const API = "https://api.stripe.com/v1";

const failureShape = z.object({
  error: z.object({
    code: z.string().optional(),
    message: z.string().optional(),
    payment_intent: z.object({ status: z.string() }).optional(),
  }),
});

const intentShape = z.object({ id: z.string(), client_secret: z.string() });

export interface StripeKeys {
  readonly secretKey: string;
  readonly publishableKey: string;
}

export function stripeProvider({ secretKey, publishableKey }: StripeKeys, send: typeof fetch = fetch): PaymentProvider {
  async function call(path: string, init: RequestInit & { headers?: Record<string, string> }) {
    const response = await send(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${secretKey}`, ...init.headers },
      signal: AbortSignal.timeout(15_000),
    });
    const body: unknown = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, body };
  }

  const post = (path: string, form: Record<string, string>, key?: string) =>
    call(path, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", ...(key && { "Idempotency-Key": key }) },
      body: new URLSearchParams(form).toString(),
    });

  const problem = (status: number, body: unknown) => {
    const parsed = failureShape.safeParse(body);
    return new Error(`Stripe answered ${status}: ${parsed.success ? (parsed.data.error.message ?? parsed.data.error.code) : "no detail"}`);
  };

  return {
    async lookup(paymentId) {
      const { ok, status, body } = await call(`/payment_intents/${encodeURIComponent(paymentId)}`, { method: "GET" });
      if (!ok) throw problem(status, body);
      const found = intentStateShape.parse(body);
      if (found.status !== "succeeded" && found.status !== "canceled") return null;
      return toEvent(`reconcile_${found.id}_${found.status}`, found.status, found);
    },

    async create({ orderId: order, amount }) {
      // The same order always gets the same intent back, never a second one.
      const { ok, status, body } = await post(
        "/payment_intents",
        {
          amount: String(amount.amount),
          currency: amount.currency.toLowerCase(),
          "payment_method_types[0]": "card",
          "metadata[order_id]": order,
        },
        `veld-order-${order}`,
      );
      if (!ok) throw problem(status, body);
      const intent = intentShape.parse(body);
      return {
        paymentId: intent.id,
        client: { provider: "stripe", clientSecret: intent.client_secret, publishableKey },
      };
    },

    async cancel(paymentId) {
      const { ok, status, body } = await post(`/payment_intents/${encodeURIComponent(paymentId)}/cancel`, {});
      if (ok) return true;
      const parsed = failureShape.safeParse(body);
      const state = parsed.success ? parsed.data.error.payment_intent?.status : undefined;
      if (state === "canceled") return true;
      if (state === "succeeded" || state === "processing") return false;
      throw problem(status, body);
    },

    async refund(paymentId, order) {
      const { ok, status, body } = await post("/refunds", { payment_intent: paymentId }, `veld-refund-${order}-${paymentId}`);
      const parsed = failureShape.safeParse(body);
      if (ok || (parsed.success && parsed.data.error.code === "charge_already_refunded")) return;
      throw problem(status, body);
    },
  };
}

/** Accepted age of a signed event, in seconds, either way. */
const TOLERANCE = 300;

/** Checks the `Stripe-Signature` header against the request body exactly as received. */
export function verifySignature(payload: string, header: string | null, secret: string, now: Date): boolean {
  const parts = (header ?? "").split(",").map((part) => part.split("=", 2));
  const time = parts.find(([name]) => name === "t")?.[1];
  if (!time || !/^\d+$/.test(time)) return false;
  if (Math.abs(now.getTime() / 1000 - Number(time)) > TOLERANCE) return false;

  const expected = createHmac("sha256", secret).update(`${time}.${payload}`).digest();
  // More than one `v1` is sent while a secret is being rolled.
  return parts.some(([name, value]) => {
    if (name !== "v1" || !value) return false;
    const given = Buffer.from(value, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

const TYPES: Readonly<Record<string, PaymentEvent["type"]>> = {
  "payment_intent.succeeded": "succeeded",
  "payment_intent.payment_failed": "failed",
  "payment_intent.canceled": "canceled",
};

const eventShape = z.object({
  id: z.string(),
  type: z.string(),
  livemode: z.literal(false),
  data: z.object({ object: z.unknown() }),
});

const intentEventShape = z.object({
  id: z.string(),
  amount: z.int(),
  currency: z.string(),
  metadata: z.object({ order_id: z.string().optional() }).optional(),
});

const intentStateShape = intentEventShape.extend({ status: z.string() });

function toEvent(id: string, type: PaymentEvent["type"], intent: z.infer<typeof intentEventShape>): PaymentEvent {
  return {
    id,
    type,
    paymentId: intent.id,
    amount: intent.amount,
    currency: intent.currency.toUpperCase(),
    ...(intent.metadata?.order_id && { orderId: orderId(intent.metadata.order_id) }),
  };
}

/** The event in a verified body, or `null` for kinds the store does not act on. */
export function parseEvent(payload: string): PaymentEvent | null {
  const event = eventShape.parse(JSON.parse(payload));
  const type = TYPES[event.type];
  if (!type) return null;
  return toEvent(event.id, type, intentEventShape.parse(event.data.object));
}
