import { describe, expect, it, vi } from "vitest";

import { sku } from "@/domain/catalog";
import type { Db } from "@/server/db/client";
import { createCart, findCart, saveCart } from "@/server/repositories/cart";
import { getStock } from "@/server/repositories/inventory";
import { findOrderByToken, setOrderStatus } from "@/server/repositories/order";
import { viewCart } from "@/server/services/cart";
import { destinationOf, startCheckout } from "@/server/services/checkout";
import { runMaintenance } from "@/server/services/maintenance";
import { demoProvider, handlePaymentEvent, type PaymentProvider } from "@/server/services/payments";
import { RATE_LIMITS, retryAfter } from "@/server/services/rate-limit";

import { minutes, NOW, seededDatabase } from "./database";

const address = { name: "Test Buyer", line1: "1 Test Street", city: "Austin", postcode: "78701", country: "US", state: "TX" } as const;
const DAY = 24 * 60;
const ITEM = sku("BD-M6-BLK");

async function order(db: Db, provider: PaymentProvider = demoProvider) {
  const cart = await createCart(db, { region: "US", now: NOW });
  const line = { sku: ITEM, qty: 1, addedUnitPrice: { amount: 0, currency: "USD" as const } };
  const saved = await saveCart(db, { ...cart, lines: [line] }, NOW);
  if (!saved.ok) throw new Error("seeding a cart failed");
  const view = await viewCart(db, (await findCart(db, cart.id))!, "US", NOW, destinationOf("US", address));
  const started = await startCheckout(db, provider, {
    cartId: cart.id,
    region: "US",
    key: crypto.randomUUID(),
    version: saved.value.version,
    email: "buyer@example.com",
    address,
    expectedTotal: view.total,
    now: NOW,
  });
  if (!started.ok) throw new Error(started.error.message);
  return { cartId: cart.id, order: (await findOrderByToken(db, started.value.token))! };
}

const counters = async (db: Db, now: Date) => (await getStock(db, [ITEM], now)).get(ITEM)!.inventory;

describe("maintenance", () => {
  const db = seededDatabase();

  it("frees expired holds and forgets unpaid orders after a day", async () => {
    const before = await counters(db(), NOW);
    const { order: made } = await order(db());

    expect(await runMaintenance(db(), demoProvider, minutes(20))).toMatchObject({ unpaidDeleted: 0 });
    expect(await counters(db(), minutes(20))).toEqual(before);
    expect(await findOrderByToken(db(), made.publicToken)).not.toBeNull();

    expect(await runMaintenance(db(), demoProvider, minutes(DAY + 1))).toMatchObject({ unpaidDeleted: 1 });
    expect(await findOrderByToken(db(), made.publicToken)).toBeNull();
  });

  it("keeps an unpaid order whose money is still on its way", async () => {
    const { order: made } = await order(db());
    const busy: PaymentProvider = { ...demoProvider, cancel: async () => false };

    await runMaintenance(db(), busy, minutes(DAY + 1));

    expect(await findOrderByToken(db(), made.publicToken)).toMatchObject({ status: "pending" });
    await runMaintenance(db(), demoProvider, minutes(DAY + 2));
  });

  // A checkout closes the older order even when cancelling its payment fails.
  it.each([
    ["the provider cannot be reached", async () => Promise.reject(new Error("timeout"))],
    ["the payment can no longer be cancelled", async () => false],
  ])("keeps a closed order while %s, so a late success still finds it", async (_, cancel) => {
    const stripeLike: PaymentProvider = {
      ...demoProvider,
      create: async ({ orderId }) => ({ paymentId: `pi_${orderId}`, client: { provider: "demo" } }),
    };
    const { order: made } = await order(db(), stripeLike);
    await setOrderStatus(db(), made.id, "pending", "failed");
    const refund = vi.fn(async () => {});

    await runMaintenance(db(), { ...stripeLike, cancel, refund }, minutes(DAY + 1));
    expect(await findOrderByToken(db(), made.publicToken)).toMatchObject({ status: "failed" });

    const handled = await handlePaymentEvent(
      db(),
      { ...stripeLike, refund },
      {
        id: `evt_late_${made.id}`,
        type: "succeeded",
        paymentId: made.paymentId!,
        amount: made.snapshot.total.amount,
        currency: made.snapshot.total.currency,
      },
      minutes(DAY + 2),
    );

    // The money is accounted for: either the order is paid or it goes back.
    expect(handled).toBe("handled");
    const after = await findOrderByToken(db(), made.publicToken);
    expect(["paid", "refunded"]).toContain(after?.status);
    expect(refund).toHaveBeenCalledTimes(after?.status === "refunded" ? 1 : 0);
  });

  it("asks the provider about a payment whose webhook never came", async () => {
    const before = await counters(db(), NOW);
    const { order: made } = await order(db());
    const lookup = vi.fn(async (paymentId: string) => ({
      id: `reconcile_${paymentId}`,
      type: "succeeded" as const,
      paymentId,
      amount: made.snapshot.total.amount,
      currency: made.snapshot.total.currency,
    }));

    expect(await runMaintenance(db(), { ...demoProvider, lookup }, minutes(31))).toMatchObject({ reconciled: 1 });

    expect(await findOrderByToken(db(), made.publicToken)).toMatchObject({ status: "paid" });
    expect((await counters(db(), minutes(31))).onHand).toBe(before.onHand - 1);
  });

  it("gives the units of a demo sale back after a day and deletes the address with it", async () => {
    // The sale made by the test above.
    const sold = await counters(db(), minutes(32));
    expect(await runMaintenance(db(), demoProvider, minutes(DAY + 40))).toMatchObject({ demoSalesReturned: 1 });
    expect(await counters(db(), minutes(DAY + 40))).toEqual({ onHand: sold.onHand + 1, reserved: 0 });
    expect(await runMaintenance(db(), demoProvider, minutes(DAY + 41))).toMatchObject({ demoSalesReturned: 0 });
  });

  it("keeps a paid Stripe order for thirty days", async () => {
    const stripeLike: PaymentProvider = {
      ...demoProvider,
      create: async ({ orderId }) => ({ paymentId: `pi_${orderId}`, client: { provider: "demo" } }),
    };
    const { order: made } = await order(db(), stripeLike);
    await handlePaymentEvent(
      db(),
      stripeLike,
      {
        id: "evt_paid",
        type: "succeeded",
        paymentId: made.paymentId!,
        amount: made.snapshot.total.amount,
        currency: made.snapshot.total.currency,
      },
      NOW,
    );

    await runMaintenance(db(), stripeLike, minutes(29 * DAY));
    expect(await findOrderByToken(db(), made.publicToken)).toMatchObject({ status: "paid" });
    await runMaintenance(db(), stripeLike, minutes(31 * DAY));
    expect(await findOrderByToken(db(), made.publicToken)).toBeNull();
  });

  it("deletes carts nobody has touched for thirty days", async () => {
    const cart = await createCart(db(), { region: "US", now: NOW });
    await runMaintenance(db(), demoProvider, minutes(29 * DAY));
    expect(await findCart(db(), cart.id)).not.toBeNull();
    await runMaintenance(db(), demoProvider, minutes(31 * DAY));
    expect(await findCart(db(), cart.id)).toBeNull();
  });
});

describe("rate limit", () => {
  const db = seededDatabase();
  const { max, windowMs } = RATE_LIMITS.checkout;

  it("refuses the hit after the last allowed one, per client, until the window turns", async () => {
    for (let i = 0; i < max; i += 1) expect(await retryAfter(db(), "checkout", "203.0.113.1", NOW)).toBeNull();

    expect(await retryAfter(db(), "checkout", "203.0.113.1", NOW)).toBe(windowMs / 1000);
    expect(await retryAfter(db(), "checkout", "203.0.113.2", NOW)).toBeNull();
    expect(await retryAfter(db(), "buyNow", "203.0.113.1", NOW)).toBeNull();
    expect(await retryAfter(db(), "checkout", "203.0.113.1", new Date(NOW.getTime() + windowMs))).toBeNull();
  });
});
