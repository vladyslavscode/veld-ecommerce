import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { sku } from "@/domain/catalog";
import { openPostgres, type Database, type Db } from "@/server/db/client";
import { seed } from "@/server/db/seed";
import { SEED_STATES } from "@/server/db/seed-data";
import { createCart, findCart, saveCart } from "@/server/repositories/cart";
import { getStock } from "@/server/repositories/inventory";
import { findOrderByToken } from "@/server/repositories/order";
import { changeCart, viewCart } from "@/server/services/cart";
import { destinationOf, startCheckout } from "@/server/services/checkout";
import { demoProvider, handlePaymentEvent } from "@/server/services/payments";

import { NOW } from "./database";

// PGlite has a single connection, so transactions never really overlap there.
// These do, on a real server. The database is wiped: its name must say "test".
const url = process.env.TEST_DATABASE_URL;

const address = { name: "Test Buyer", line1: "1 Test Street", city: "Austin", postcode: "78701", country: "US", state: "TX" } as const;

async function cartWith(db: Db, id: string, qty = 1) {
  const cart = await createCart(db, { region: "US", now: NOW });
  const line = { sku: sku(id), qty, addedUnitPrice: { amount: 0, currency: "USD" as const } };
  const saved = await saveCart(db, { ...cart, lines: [line] }, NOW);
  if (!saved.ok) throw new Error("seeding a cart failed");
  return saved.value;
}

async function checkout(db: Db, id: Awaited<ReturnType<typeof cartWith>>["id"], email: string) {
  const cart = (await findCart(db, id))!;
  const view = await viewCart(db, cart, "US", NOW, destinationOf("US", address));
  return () =>
    startCheckout(db, demoProvider, {
      cartId: id,
      region: "US",
      key: crypto.randomUUID(),
      version: cart.version,
      email,
      address,
      expectedTotal: view.total,
      now: NOW,
    });
}

const units = async (db: Db, id: string) => (await getStock(db, [sku(id)], NOW)).get(sku(id))!.inventory;

describe.skipIf(!url)("concurrent requests on Postgres", () => {
  let database: Database;
  let db: Db;

  beforeAll(async () => {
    if (!new URL(url!).pathname.includes("test")) throw new Error("TEST_DATABASE_URL must name a test database.");
    const wipe = await openPostgres(url!);
    await wipe.db.execute(sql`drop schema if exists public cascade`);
    await wipe.db.execute(sql`drop schema if exists drizzle cascade`);
    await wipe.db.execute(sql`create schema public`);
    await wipe.close();
    database = await openPostgres(url!, { applyMigrations: true });
    db = database.db;
    await seed(db, NOW);
  });
  afterAll(() => database?.close());

  it("sells the last unit to exactly one of eight checkouts", async () => {
    // Seeded with a single unit on hand.
    const last = "LN-210-SLV";
    const starts = [];
    for (let i = 0; i < 8; i += 1) starts.push(await checkout(db, (await cartWith(db, last)).id, `b${i}@example.com`));

    const results = await Promise.all(starts.map((start) => start()));

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.error.code === "OUT_OF_STOCK")).toHaveLength(7);
    expect(await units(db, last)).toEqual({ onHand: 1, reserved: 1 });
  });

  it("keeps one email inside a drop's limit across carts paying at once", async () => {
    const id = SEED_STATES.liveDrop; // Limit of 2 per customer.
    const starts = [];
    for (let i = 0; i < 4; i += 1) starts.push(await checkout(db, (await cartWith(db, id)).id, "one@example.com"));

    const results = await Promise.all(starts.map((start) => start()));

    expect(results.filter((result) => result.ok)).toHaveLength(2);
    expect(results.filter((result) => !result.ok && result.error.code === "LIMIT_EXCEEDED")).toHaveLength(2);
  });

  it("applies one payment event delivered several times at once, once", async () => {
    const id = "BD-M6-BLK";
    const before = await units(db, id);
    const started = await (await checkout(db, (await cartWith(db, id)).id, "twice@example.com"))();
    if (!started.ok) throw new Error(started.error.message);
    const order = (await findOrderByToken(db, started.value.token))!;
    const refund = vi.fn(demoProvider.refund);
    const event = {
      id: "evt_concurrent",
      type: "succeeded" as const,
      paymentId: order.paymentId!,
      amount: order.snapshot.total.amount,
      currency: order.snapshot.total.currency,
    };

    await Promise.all(Array.from({ length: 5 }, () => handlePaymentEvent(db, { ...demoProvider, refund }, event, NOW)));

    expect(await findOrderByToken(db, order.publicToken)).toMatchObject({ status: "paid" });
    expect(await units(db, id)).toEqual({ onHand: before.onHand - 1, reserved: before.reserved });
    expect(refund).not.toHaveBeenCalled();
  });

  it("lets one of two changes to the same cart version through", async () => {
    const cart = await cartWith(db, "BK-66-BLK");
    const add = () =>
      changeCart(db, {
        id: cart.id,
        version: cart.version,
        requestKey: crypto.randomUUID(),
        action: { type: "add", sku: "BK-66-BLK", qty: 1 },
        region: "US",
        now: NOW,
      });

    const results = await Promise.all([add(), add()]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({ error: { code: "VERSION_CONFLICT" } });
    expect((await findCart(db, cart.id))!.lines).toMatchObject([{ qty: 2 }]);
  });

  it("does not deadlock when carts with the same items in opposite order pay together", async () => {
    const both = async (first: string, second: string, email: string) => {
      const cart = await cartWith(db, first);
      const saved = await saveCart(
        db,
        { ...cart, lines: [...cart.lines, { ...cart.lines[0]!, sku: sku(second) }] },
        NOW,
      );
      if (!saved.ok) throw new Error("seeding a cart failed");
      return checkout(db, cart.id, email);
    };
    const starts = [];
    for (let i = 0; i < 6; i += 1) {
      const pair: [string, string] = i % 2 ? ["BK-66-BLK", "BK-69-BLK"] : ["BK-69-BLK", "BK-66-BLK"];
      starts.push(await both(...pair, `d${i}@example.com`));
    }

    const results = await Promise.all(starts.map((start) => start()));

    expect(results.every((result) => result.ok || result.error.code === "OUT_OF_STOCK")).toBe(true);
  });
});
