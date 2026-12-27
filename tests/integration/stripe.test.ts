import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { money } from "@/domain/money";
import { orderId } from "@/domain/order";
import { parseEvent, stripeProvider, verifySignature } from "@/server/services/stripe";

// Made up for the test: nothing here reaches Stripe.
const secret = "whsec_unit_test_only";
const now = new Date("2026-06-15T12:00:00Z");
const seconds = now.getTime() / 1000;

const sign = (payload: string, time = seconds, key = secret) =>
  `t=${time},v1=${createHmac("sha256", key).update(`${time}.${payload}`).digest("hex")}`;

const body = (type: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: "evt_1",
    type,
    livemode: false,
    data: { object: { id: "pi_1", amount: 165_000, currency: "usd", metadata: { order_id: "o1" } } },
    ...extra,
  });

describe("webhook signature", () => {
  const payload = body("payment_intent.succeeded");

  it("accepts the body exactly as signed", () => {
    expect(verifySignature(payload, sign(payload), secret, now)).toBe(true);
    // While a secret is rolled there are two signatures.
    expect(verifySignature(payload, `${sign(payload)},v1=00`, secret, now)).toBe(true);
  });

  it("refuses anything else", () => {
    expect(verifySignature(`${payload} `, sign(payload), secret, now)).toBe(false);
    expect(verifySignature(payload, sign(payload, seconds, "whsec_other"), secret, now)).toBe(false);
    expect(verifySignature(payload, sign(payload, seconds - 301), secret, now)).toBe(false);
    for (const header of [null, "", "t=abc,v1=00", `v1=00`, `t=${seconds}`]) {
      expect(verifySignature(payload, header, secret, now)).toBe(false);
    }
  });
});

describe("webhook events", () => {
  it("reads a payment event", () => {
    expect(parseEvent(body("payment_intent.succeeded"))).toEqual({
      id: "evt_1",
      type: "succeeded",
      paymentId: "pi_1",
      orderId: "o1",
      amount: 165_000,
      currency: "USD",
    });
  });

  it("skips other kinds and refuses live mode", () => {
    expect(parseEvent(body("charge.updated"))).toBeNull();
    expect(() => parseEvent(body("payment_intent.succeeded", { livemode: true }))).toThrow();
  });
});

describe("Stripe requests", () => {
  const keys = { secretKey: "sk_test_unit", publishableKey: "pk_test_unit" };
  const answer = (status: number, value: unknown) => vi.fn<typeof fetch>(async () => Response.json(value, { status }));

  it("creates an intent with the order as idempotency key", async () => {
    const send = answer(200, { id: "pi_1", client_secret: "pi_1_secret" });

    const created = await stripeProvider(keys, send).create({ orderId: orderId("o1"), amount: money(165_000, "USD") });

    expect(created).toEqual({
      paymentId: "pi_1",
      client: { provider: "stripe", clientSecret: "pi_1_secret", publishableKey: "pk_test_unit" },
    });
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe("https://api.stripe.com/v1/payment_intents");
    expect(init?.headers).toMatchObject({ "Idempotency-Key": "veld-order-o1" });
    expect(Object.fromEntries(new URLSearchParams(init?.body as string))).toEqual({
      amount: "165000",
      currency: "usd",
      "payment_method_types[0]": "card",
      "metadata[order_id]": "o1",
    });
  });

  it("says when a payment can no longer be cancelled", async () => {
    const refusal = (status: string) => answer(400, { error: { payment_intent: { status } } });
    expect(await stripeProvider(keys, refusal("succeeded")).cancel("pi_1")).toBe(false);
    expect(await stripeProvider(keys, refusal("canceled")).cancel("pi_1")).toBe(true);
    await expect(stripeProvider(keys, answer(500, {})).cancel("pi_1")).rejects.toThrow("500");
  });

  it("treats a refund that was already made as done", async () => {
    const done = answer(400, { error: { code: "charge_already_refunded" } });
    await expect(stripeProvider(keys, done).refund("pi_1", orderId("o1"))).resolves.toBeUndefined();
    await expect(stripeProvider(keys, answer(500, {})).refund("pi_1", orderId("o1"))).rejects.toThrow();
  });
});

describe("with Stripe configured", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const configure = (secretKey = "sk_test_unit") => {
    vi.resetModules();
    vi.stubEnv("STRIPE_SECRET_KEY", secretKey);
    vi.stubEnv("STRIPE_PUBLISHABLE_KEY", "pk_test_unit");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
  };

  const deliver = async (payload: string, signature: string) => {
    const { POST } = await import("@/app/api/webhooks/stripe/route");
    return POST(new Request("http://store.test/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": signature },
      body: payload,
    }));
  };

  it("takes only signed events", async () => {
    configure();
    const payload = body("charge.updated");
    const time = Math.floor(Date.now() / 1000);

    expect((await deliver(payload, sign(payload, time, "whsec_forged"))).status).toBe(400);
    expect((await deliver(payload, sign(payload, time))).status).toBe(200);
  });

  it("refuses to start with a live key or half a setup", async () => {
    configure("sk_live_never");
    await expect(import("@/config/env")).rejects.toThrow("test mode");
    configure("");
    await expect(import("@/config/env")).rejects.toThrow("all three");
  });
});
