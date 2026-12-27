import { describe, expect, it, vi } from "vitest";

import { sku, type Sku } from "@/domain/catalog";
import type { Address } from "@/domain/order";
import type { Db } from "@/server/db/client";
import { SEED_STATES } from "@/server/db/seed-data";
import { createCart, findCart, saveCart } from "@/server/repositories/cart";
import { getStock } from "@/server/repositories/inventory";
import { findOrderByToken, findPendingOrders } from "@/server/repositories/order";
import { viewCart } from "@/server/services/cart";
import { destinationOf, startCheckout, type StartInput } from "@/server/services/checkout";
import { demoProvider, handlePaymentEvent, type PaymentEvent, type PaymentProvider } from "@/server/services/payments";

import { minutes, NOW, seededDatabase } from "./database";

const address: Address = {
  name: "Test Buyer",
  line1: "1 Test Street",
  city: "Portland",
  postcode: "97201",
  country: "US",
  state: "OR",
};

async function cartWith(db: Db, items: [string, number][], promoCode?: string) {
  const cart = await createCart(db, { region: "US", now: NOW });
  const lines = items.map(([id, qty]) => ({ sku: sku(id), qty, addedUnitPrice: { amount: 0, currency: "USD" as const } }));
  const saved = await saveCart(db, { ...cart, lines, ...(promoCode && { promoCode }) }, NOW);
  if (!saved.ok) throw new Error("seeding a cart failed");
  return saved.value;
}

/** What the checkout page sends: the total it shows and the version it read. */
async function request(db: Db, id: Awaited<ReturnType<typeof cartWith>>["id"], extra: Partial<StartInput> = {}) {
  const cart = (await findCart(db, id))!;
  const view = await viewCart(db, cart, "US", extra.now ?? NOW, destinationOf("US", address));
  return {
    cartId: id,
    region: "US",
    key: crypto.randomUUID(),
    version: cart.version,
    email: "buyer@example.com",
    address,
    expectedTotal: view.total,
    now: NOW,
    ...extra,
  } satisfies StartInput;
}

function recording(overrides: Partial<PaymentProvider> = {}) {
  return {
    create: vi.fn(overrides.create ?? demoProvider.create),
    cancel: vi.fn(overrides.cancel ?? demoProvider.cancel),
    refund: vi.fn(overrides.refund ?? demoProvider.refund),
  };
}

async function start(db: Db, input: StartInput, provider: PaymentProvider = demoProvider) {
  const result = await startCheckout(db, provider, input);
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  const order = (await findOrderByToken(db, result.value.token))!;
  return { started: result.value, order };
}

const success = (order: Awaited<ReturnType<typeof start>>["order"], extra: Partial<PaymentEvent> = {}): PaymentEvent => ({
  id: `evt_${crypto.randomUUID()}`,
  type: "succeeded",
  paymentId: order.paymentId!,
  orderId: order.id,
  amount: order.snapshot.total.amount,
  currency: order.snapshot.total.currency,
  ...extra,
});

const stock = async (db: Db, id: Sku | string, now = NOW) => (await getStock(db, [sku(id)], now)).get(sku(id))!.inventory;
const statusOf = async (db: Db, token: string) => (await findOrderByToken(db, token))!.status;

describe("starting a payment", () => {
  const db = seededDatabase();

  it("prices the order on the server and holds the units", async () => {
    const cart = await cartWith(db(), [["BD-M6-BLK", 1]]);
    const { started, order } = await start(db(), await request(db(), cart.id));

    expect(started).toMatchObject({ status: "pending", expiresAt: minutes(15), payment: { provider: "demo" } });
    expect(order.status).toBe("pending");
    expect(order.snapshot.subtotal).toEqual({ amount: 165_000, currency: "USD" });
    expect((await stock(db(), "BD-M6-BLK")).reserved).toBe(1);
  });

  it("asks to confirm when the total on screen is not the server's", async () => {
    const cart = await cartWith(db(), [["BD-M6-BLK", 1]]);
    const input = await request(db(), cart.id);
    const provider = recording();

    const result = await startCheckout(db(), provider, { ...input, expectedTotal: 1 });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "PRICE_CHANGED", details: { cart: { total: input.expectedTotal } } },
    });
    expect(provider.create).not.toHaveBeenCalled();
    expect(await findPendingOrders(db(), cart.id)).toEqual([]);
  });

  it("notices a promo code that ran out since the total was shown", async () => {
    const cart = await cartWith(db(), [["BD-M6-BLK", 1]], "FILM10");
    const input = await request(db(), cart.id);
    const later = new Date(NOW.getTime() + 91 * 24 * 60 * 60 * 1000);

    const result = await startCheckout(db(), demoProvider, { ...input, now: later });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "PRICE_CHANGED", details: { cart: { promo: { status: "rejected", reason: "expired" } } } },
    });
  });

  it("refuses a cart that changed since it was read", async () => {
    const cart = await cartWith(db(), [["BD-M6-BLK", 1]]);
    const input = await request(db(), cart.id);
    await saveCart(db(), cart, NOW);

    expect(await startCheckout(db(), demoProvider, input)).toMatchObject({
      ok: false,
      error: { code: "VERSION_CONFLICT" },
    });
  });

  it("checks compatibility again", async () => {
    const cart = await createCart(db(), { region: "US", now: NOW });
    const line = (id: string) => ({ sku: sku(id), qty: 1, buildId: "b", addedUnitPrice: { amount: 0, currency: "USD" as const } });
    // A V2 body with a V1 lens.
    await saveCart(db(), { ...cart, lines: [line("BD-F45-BLK"), line("LN-150-BLK")] }, NOW);

    expect(await startCheckout(db(), demoProvider, await request(db(), cart.id))).toMatchObject({
      ok: false,
      error: { code: "INCOMPATIBLE_BUILD" },
    });
  });

  it("gives the last unit to one of two checkouts", async () => {
    const [first, second] = [await cartWith(db(), [["LN-210-SLV", 1]]), await cartWith(db(), [["LN-210-SLV", 1]])];
    const inputs = [
      await request(db(), first.id, { email: "one@example.com" }),
      await request(db(), second.id, { email: "two@example.com" }),
    ];

    const results = await Promise.all(inputs.map((input) => startCheckout(db(), demoProvider, input)));

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ error: { code: "OUT_OF_STOCK", details: { sku: "LN-210-SLV" } } });
    expect(await stock(db(), "LN-210-SLV")).toEqual({ onHand: 1, reserved: 1 });
  });

  it("makes one order and one payment however often it is asked", async () => {
    const cart = await cartWith(db(), [["BK-66-BLK", 1]]);
    const input = await request(db(), cart.id);
    const provider = recording();

    const [first, again] = await Promise.all([start(db(), input, provider), start(db(), input, provider)]);
    // A reload sends a new key for the same order.
    const reloaded = await start(db(), { ...input, key: crypto.randomUUID() }, provider);

    expect(again.order.id).toBe(first.order.id);
    expect(reloaded.order.id).toBe(first.order.id);
    expect(new Set(provider.create.mock.calls.map(([call]) => call.orderId))).toEqual(new Set([first.order.id]));
    expect(await findPendingOrders(db(), cart.id)).toHaveLength(1);
    expect((await stock(db(), "BK-66-BLK")).reserved).toBe(1);
  });

  it("closes the earlier attempt when the details change", async () => {
    const cart = await cartWith(db(), [["BK-69-BLK", 1]]);
    const provider = recording();
    const first = await start(db(), await request(db(), cart.id), provider);
    await start(db(), await request(db(), cart.id, { email: "other@example.com" }), provider);

    expect(await statusOf(db(), first.order.publicToken)).toBe("failed");
    expect(provider.cancel).toHaveBeenCalledWith(first.order.paymentId);
    expect((await stock(db(), "BK-69-BLK")).reserved).toBe(1);
  });

  it("does not start a second payment when the first one has gone through", async () => {
    const cart = await cartWith(db(), [["VF-WL-BLK", 1]]);
    const provider = recording({ cancel: async () => false });
    const first = await start(db(), await request(db(), cart.id), provider);

    const second = await startCheckout(db(), provider, await request(db(), cart.id, { email: "other@example.com" }));

    expect(second).toMatchObject({
      ok: false,
      error: { code: "PAYMENT_FAILED", details: { token: first.order.publicToken } },
    });
    expect(provider.create).toHaveBeenCalledTimes(1);
    expect((await stock(db(), "VF-WL-BLK")).reserved).toBe(0);
  });

  it("releases the hold when the payment cannot be opened", async () => {
    const cart = await cartWith(db(), [["VF-WL-SLV", 1]]);
    const provider = recording({
      create: async () => {
        throw new Error("provider is down");
      },
    });

    expect(await startCheckout(db(), provider, await request(db(), cart.id))).toMatchObject({
      ok: false,
      error: { code: "PAYMENT_FAILED" },
    });
    expect((await stock(db(), "VF-WL-SLV")).reserved).toBe(0);
  });

  it("limits a drop per email across carts, held or paid", async () => {
    const drop = SEED_STATES.liveDrop;
    const first = await cartWith(db(), [[drop, 2]]);
    const { order } = await start(db(), await request(db(), first.id, { email: "Fan@Example.com" }));

    const second = await cartWith(db(), [[drop, 1]]);
    const whileHeld = await startCheckout(db(), demoProvider, await request(db(), second.id, { email: "fan@example.com" }));
    await handlePaymentEvent(db(), demoProvider, success(order), NOW);
    const afterPaying = await startCheckout(db(), demoProvider, await request(db(), second.id, { email: "fan@example.com " }));

    for (const result of [whileHeld, afterPaying]) {
      expect(result).toMatchObject({ ok: false, error: { code: "LIMIT_EXCEEDED" } });
    }
  });

  it("does not sell a drop before it opens", async () => {
    const cart = await cartWith(db(), [[SEED_STATES.upcomingDrop, 1]]);
    expect(await startCheckout(db(), demoProvider, await request(db(), cart.id))).toMatchObject({
      ok: false,
      error: { code: "OUT_OF_STOCK" },
    });
  });
});

describe("payment events", () => {
  const db = seededDatabase();

  it("sells once and empties the cart, however often the event arrives", async () => {
    const cart = await cartWith(db(), [["BD-M6-BLK", 2]]);
    const { order } = await start(db(), await request(db(), cart.id));
    const before = await stock(db(), "BD-M6-BLK");
    const event = success(order);

    const outcomes = await Promise.all([
      handlePaymentEvent(db(), demoProvider, event, NOW),
      handlePaymentEvent(db(), demoProvider, event, NOW),
    ]);
    expect(await handlePaymentEvent(db(), demoProvider, event, NOW)).toBe("duplicate");
    // A different event about the same payment changes nothing either.
    await handlePaymentEvent(db(), demoProvider, success(order), NOW);

    expect(outcomes).toContain("handled");
    expect(await statusOf(db(), order.publicToken)).toBe("paid");
    expect(await stock(db(), "BD-M6-BLK")).toEqual({ onHand: before.onHand - 2, reserved: 0 });
    expect((await findCart(db(), cart.id))!.lines).toEqual([]);
  });

  it("keeps the hold after a declined card, so it can be tried again", async () => {
    const cart = await cartWith(db(), [["BK-66-BLK", 1]]);
    const { order } = await start(db(), await request(db(), cart.id));

    await handlePaymentEvent(db(), demoProvider, success(order, { type: "failed" }), NOW);
    expect(await statusOf(db(), order.publicToken)).toBe("pending");
    expect((await stock(db(), "BK-66-BLK")).reserved).toBe(1);

    await handlePaymentEvent(db(), demoProvider, success(order), NOW);
    expect(await statusOf(db(), order.publicToken)).toBe("paid");
  });

  it("frees the units of a cancelled payment", async () => {
    const cart = await cartWith(db(), [["VF-WL-BLK", 1]]);
    const { order } = await start(db(), await request(db(), cart.id));

    await handlePaymentEvent(db(), demoProvider, success(order, { type: "canceled" }), NOW);

    expect(await statusOf(db(), order.publicToken)).toBe("failed");
    expect((await stock(db(), "VF-WL-BLK")).reserved).toBe(0);
  });

  it("takes the units again when the hold ran out before the payment arrived", async () => {
    const cart = await cartWith(db(), [["VF-WL-SLV", 1]]);
    const { order } = await start(db(), await request(db(), cart.id));
    const before = await stock(db(), "VF-WL-SLV", minutes(20));
    expect(before.reserved).toBe(0);

    await handlePaymentEvent(db(), demoProvider, success(order), minutes(20));

    expect(await statusOf(db(), order.publicToken)).toBe("paid");
    expect(await stock(db(), "VF-WL-SLV", minutes(20))).toEqual({ onHand: before.onHand - 1, reserved: 0 });
  });

  it("refunds when the hold ran out and someone else took the unit", async () => {
    const late = await cartWith(db(), [["LN-210-SLV", 1]]);
    const input = await request(db(), late.id, { email: "late@example.com" });
    const { order } = await start(db(), input);

    expect(await startCheckout(db(), demoProvider, { ...input, now: minutes(16) })).toMatchObject({
      ok: false,
      error: { code: "RESERVATION_EXPIRED" },
    });
    const other = await cartWith(db(), [["LN-210-SLV", 1]]);
    await start(db(), await request(db(), other.id, { email: "quick@example.com", now: minutes(16) }));

    const provider = recording();
    await handlePaymentEvent(db(), provider, success(order), minutes(17));

    expect(provider.refund).toHaveBeenCalledWith(order.paymentId, order.id);
    expect(await findOrderByToken(db(), order.publicToken)).toMatchObject({ status: "refunded", refundReason: "sold_out" });
    expect(await stock(db(), "LN-210-SLV", minutes(17))).toEqual({ onHand: 1, reserved: 1 });
  });

  it("refunds a second payment for the same cart", async () => {
    const cart = await cartWith(db(), [["BK-69-BLK", 1]]);
    const first = await start(db(), await request(db(), cart.id));
    const second = await start(db(), await request(db(), cart.id, { email: "other@example.com" }));
    const provider = recording();

    await handlePaymentEvent(db(), provider, success(second.order), NOW);
    await handlePaymentEvent(db(), provider, success(first.order), NOW);

    expect(provider.refund).toHaveBeenCalledExactlyOnceWith(first.order.paymentId, first.order.id);
    expect(await findOrderByToken(db(), first.order.publicToken)).toMatchObject({ refundReason: "duplicate" });
  });

  it("refunds an amount that does not match the order", async () => {
    const cart = await cartWith(db(), [["BK-66-BLK", 1]]);
    const { order } = await start(db(), await request(db(), cart.id));

    await handlePaymentEvent(db(), demoProvider, success(order, { amount: 1 }), NOW);

    expect(await findOrderByToken(db(), order.publicToken)).toMatchObject({ status: "refunded", refundReason: "amount" });
  });

  it("asks for a refund again when the first request failed", async () => {
    const cart = await cartWith(db(), [["BK-66-BLK", 1]]);
    const { order } = await start(db(), await request(db(), cart.id));
    let fails = true;
    const provider = recording({
      refund: async () => {
        if (fails) throw new Error("provider is down");
      },
    });
    const event = success(order, { amount: 1 });

    await expect(handlePaymentEvent(db(), provider, event, NOW)).rejects.toThrow("provider is down");
    fails = false;
    expect(await handlePaymentEvent(db(), provider, event, NOW)).toBe("handled");
    expect(provider.refund).toHaveBeenCalledTimes(2);
  });

  it("ignores a payment no order asked for", async () => {
    const event: PaymentEvent = { id: "evt_x", type: "succeeded", paymentId: "pi_x", amount: 1, currency: "USD" };
    expect(await handlePaymentEvent(db(), demoProvider, event, NOW)).toBe("unknown");
  });
});
