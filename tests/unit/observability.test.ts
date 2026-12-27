import { describe, expect, it, vi } from "vitest";

import { errorText } from "@/server/observability/log";
import { sentryReporter } from "@/server/observability/report";
import { stripeProvider } from "@/server/services/stripe";

describe("error reporting", () => {
  it("leaves a failed query's parameters out", () => {
    const failed = new Error("Failed query: select 1\nparams: buyer@example.com", { cause: new Error("connection lost") });
    expect(errorText(failed)).toBe("Error: connection lost");
    expect(errorText(new Error("Failed query: x params: buyer@example.com"))).toBe("Error");
  });

  it("sends Sentry an envelope with the message and the identifiers only", async () => {
    const send = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));

    await sentryReporter("https://public@o1.ingest.example/42", send).report("cart failed", { requestId: "r1" });

    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe("https://o1.ingest.example/api/42/envelope/?sentry_key=public&sentry_version=7");
    const [, item, event] = String(init!.body).split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(item).toEqual({ type: "event" });
    expect(event).toMatchObject({ level: "error", message: { formatted: "cart failed" }, tags: { requestId: "r1" } });
  });
});

describe("asking Stripe about a payment", () => {
  const answer = (body: unknown) =>
    stripeProvider(
      { secretKey: "sk_test_x", publishableKey: "pk_test_x" },
      async () => Response.json(body),
    ).lookup!("pi_1");
  const intent = { id: "pi_1", amount: 5000, currency: "usd", metadata: { order_id: "o1" } };

  it("turns a finished intent into the event it should have sent", async () => {
    expect(await answer({ ...intent, status: "succeeded" })).toEqual({
      id: "reconcile_pi_1_succeeded",
      type: "succeeded",
      paymentId: "pi_1",
      amount: 5000,
      currency: "USD",
      orderId: "o1",
    });
    expect(await answer({ ...intent, status: "canceled" })).toMatchObject({ type: "canceled" });
  });

  it("leaves an open one alone", async () => {
    expect(await answer({ ...intent, status: "requires_payment_method" })).toBeNull();
  });
});
