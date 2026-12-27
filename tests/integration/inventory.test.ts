import { describe, expect, it } from "vitest";

import type { CartId } from "@/domain/cart";
import { sku, type Sku } from "@/domain/catalog";
import { orderId } from "@/domain/order";
import type { Db } from "@/server/db/client";
import { SEED_STATES } from "@/server/db/seed-data";
import { createCart } from "@/server/repositories/cart";
import { commitOrder, getStock, releaseCart, reserve } from "@/server/repositories/inventory";

import { minutes, NOW, seededDatabase } from "./database";

const newCart = async (db: Db): Promise<CartId> => (await createCart(db, { region: "US", now: NOW })).id;

const counters = async (db: Db, id: Sku, now = NOW) => (await getStock(db, [id], now)).get(id)!.inventory;

describe("reservations", () => {
  const db = seededDatabase();
  // Seeded with a single unit on hand.
  const last = sku("LN-210-SLV");

  it("gives the last unit to one of two checkouts", async () => {
    const [first, second] = [await newCart(db()), await newCart(db())];
    const results = await Promise.all(
      [first, second].map((cartId) => reserve(db(), { cartId, items: [{ sku: last, qty: 1 }], now: NOW })),
    );

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ error: { code: "OUT_OF_STOCK", sku: last } });
    expect(await counters(db(), last)).toEqual({ onHand: 1, reserved: 1 });
  });

  it("frees an expired reservation on the next access", async () => {
    expect(await counters(db(), last, minutes(14))).toEqual({ onHand: 1, reserved: 1 });
    expect(await counters(db(), last, minutes(15))).toEqual({ onHand: 1, reserved: 0 });

    const cartId = await newCart(db());
    const result = await reserve(db(), { cartId, items: [{ sku: last, qty: 1 }], now: minutes(16) });
    expect(result.ok).toBe(true);
  });

  it("holds all items or none", async () => {
    const cartId = await newCart(db());
    const free = sku("BK-66-BLK");
    const result = await reserve(db(), {
      cartId,
      items: [
        { sku: free, qty: 2 },
        { sku: sku("LN-150-SLV"), qty: 1 },
      ],
      now: NOW,
    });

    expect(result).toMatchObject({ ok: false, error: { sku: "LN-150-SLV" } });
    expect(await counters(db(), free)).toEqual({ onHand: 8, reserved: 0 });
  });

  it("replaces the cart's earlier reservation and can release it", async () => {
    const cartId = await newCart(db());
    const item = sku("BK-69-BLK");
    await reserve(db(), { cartId, items: [{ sku: item, qty: 3 }], now: NOW });
    await reserve(db(), { cartId, items: [{ sku: item, qty: 1 }, { sku: item, qty: 1 }], now: NOW });
    expect(await counters(db(), item)).toEqual({ onHand: 8, reserved: 2 });

    await releaseCart(db(), cartId);
    expect(await counters(db(), item)).toEqual({ onHand: 8, reserved: 0 });
  });

  it("turns a paid reservation into a sale once", async () => {
    const cartId = await newCart(db());
    const item = sku("VF-WL-BLK");
    const order = orderId("order-commit");
    await reserve(db(), { cartId, items: [{ sku: item, qty: 2 }], now: NOW, orderId: order });

    expect(await commitOrder(db(), order)).toEqual([{ sku: item, qty: 2, source: "stock" }]);
    expect(await commitOrder(db(), order)).toEqual([]);
    expect(await counters(db(), item)).toEqual({ onHand: 6, reserved: 0 });
  });

  it("reserves preorder units only while nothing is on hand", async () => {
    const id = sku(SEED_STATES.preorder);
    const cartId = await newCart(db());
    const order = orderId("order-preorder");
    const result = await reserve(db(), { cartId, items: [{ sku: id, qty: 2 }], now: NOW, orderId: order });
    expect(result).toMatchObject({ ok: true, value: { items: [{ source: "preorder" }] } });

    await commitOrder(db(), order);
    expect((await getStock(db(), [id], NOW)).get(id)?.preorder).toMatchObject({ sold: 2, reserved: 0 });
  });

  it("rejects quantities that are not positive whole numbers", async () => {
    const cartId = await newCart(db());
    for (const qty of [0, -1, 1.5]) {
      const result = await reserve(db(), { cartId, items: [{ sku: last, qty }], now: NOW });
      expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
    }
  });
});
