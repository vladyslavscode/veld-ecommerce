import { describe, expect, it } from "vitest";

import type { Cart } from "@/domain/cart";
import { sku } from "@/domain/catalog";
import { money } from "@/domain/money";
import type { OrderSnapshot } from "@/domain/order";
import { createCart, findCart, saveCart } from "@/server/repositories/cart";
import { createOrder, findOrderByToken, setOrderStatus, unitsBought } from "@/server/repositories/order";

import { NOW, seededDatabase } from "./database";

const db = seededDatabase();

const line = { sku: sku("LN-80-BRS"), qty: 2, addedUnitPrice: money(175_000, "USD") };

describe("carts", () => {
  it("saves lines and grows the version", async () => {
    const cart = await createCart(db(), { region: "US", now: NOW });
    const saved = await saveCart(db(), { ...cart, promoCode: "FILM10", lines: [line] }, NOW);

    expect(saved).toMatchObject({ ok: true, value: { version: 2 } });
    expect(await findCart(db(), cart.id)).toEqual({ ...cart, version: 2, promoCode: "FILM10", lines: [line] });
  });

  it("refuses a save based on an old version", async () => {
    const cart = await createCart(db(), { region: "US", now: NOW });
    await saveCart(db(), { ...cart, lines: [line] }, NOW);
    const stale = await saveCart(db(), { ...cart, lines: [] }, NOW);

    expect(stale).toMatchObject({ ok: false, error: { code: "VERSION_CONFLICT" } });
    expect((await findCart(db(), cart.id))?.lines).toEqual([line]);
  });

  it("reports a missing cart", async () => {
    const cart = await createCart(db(), { region: "US", now: NOW });
    const missing: Cart = { ...cart, id: "gone" as Cart["id"] };

    expect(await saveCart(db(), missing, NOW)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(await findCart(db(), missing.id)).toBeNull();
  });

  it("does not allow two lines for the same SKU and build", async () => {
    const cart = await createCart(db(), { region: "US", now: NOW });
    await expect(saveCart(db(), { ...cart, lines: [line, line] }, NOW)).rejects.toThrow();
    // The failed save left nothing behind.
    expect(await findCart(db(), cart.id)).toEqual(cart);
  });
});

describe("orders", () => {
  const usd = (amount: number) => money(amount, "USD");
  const snapshot: OrderSnapshot = {
    region: "US",
    currency: "USD",
    lines: [
      {
        sku: line.sku,
        name: "80mm f/2.8 Standard",
        options: { finish: "Raw brass" },
        qty: 2,
        unitPrice: usd(175_000),
        subtotal: usd(350_000),
        buildDiscount: usd(0),
        promoDiscount: usd(0),
        net: usd(350_000),
        tax: usd(0),
      },
    ],
    subtotal: usd(350_000),
    buildDiscount: usd(0),
    promoDiscount: usd(0),
    shipping: usd(0),
    shippingTax: usd(0),
    tax: usd(0),
    taxIncluded: false,
    total: usd(350_000),
    address: { name: "Test Buyer", line1: "1 Test Street", city: "Portland", postcode: "97201", country: "US", state: "OR" },
  };

  it("keeps the snapshot and counts units only once paid", async () => {
    const cart = await createCart(db(), { region: "US", now: NOW });
    const order = await createOrder(db(), { cartId: cart.id, email: " Buyer@Example.com ", snapshot, now: NOW });

    expect(await findOrderByToken(db(), order.publicToken)).toEqual(order);
    expect(order.publicToken).toHaveLength(32);
    expect(await findOrderByToken(db(), "guess")).toBeNull();
    expect(await unitsBought(db(), "buyer@example.com", [line.sku])).toEqual(new Map());

    expect(await setOrderStatus(db(), order.id, "pending", "paid")).toBe(true);
    expect(await setOrderStatus(db(), order.id, "pending", "paid")).toBe(false);
    expect(await unitsBought(db(), "buyer@example.com", [line.sku])).toEqual(new Map([[line.sku, 2]]));
  });
});
