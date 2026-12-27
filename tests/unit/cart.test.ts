import { describe, expect, it } from "vitest";

import { sellableUnits } from "@/domain/availability";
import { addLine, countUnits, removeLine, setLineQty, unitsOf, type CartLine } from "@/domain/cart";
import { sku } from "@/domain/catalog";
import { money } from "@/domain/money";

const A = sku("A");
const line = (qty: number, extra: Partial<CartLine> = {}): CartLine => ({
  sku: A,
  qty,
  addedUnitPrice: money(100, "USD"),
  ...extra,
});

describe("cart lines", () => {
  it("adds to the matching line and keeps the price first seen", () => {
    const lines = addLine([line(1)], line(2, { addedUnitPrice: money(999, "USD") }));
    expect(lines).toEqual([line(3)]);
  });

  it("keeps a build line apart from a loose one", () => {
    const lines = addLine([line(1, { buildId: "b1" })], line(1));
    expect(lines).toHaveLength(2);
    expect(unitsOf(lines, A)).toBe(2);
    expect(countUnits(setLineQty(lines, { sku: A, buildId: "b1" }, 4))).toBe(5);
    expect(removeLine(lines, { sku: A })).toEqual([line(1, { buildId: "b1" })]);
  });
});

describe("sellable units", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  const hours = (count: number) => new Date(now.getTime() + count * 3_600_000);

  it("is the stock not held by others", () => {
    expect(sellableUnits({ inventory: { onHand: 5, reserved: 2 }, now })).toBe(3);
    expect(sellableUnits({ inventory: { onHand: 2, reserved: 2 }, now })).toBe(0);
  });

  it("is nothing before a drop opens", () => {
    const drop = { startsAt: hours(1), endsAt: hours(2), allocation: 10, perCustomerLimit: 1 };
    expect(sellableUnits({ inventory: { onHand: 10, reserved: 0 }, drop, now })).toBe(0);
  });

  it("is what is left of a preorder batch", () => {
    const preorder = { allocation: 10, sold: 3, reserved: 1, shipWindow: { from: hours(1), to: hours(2) } };
    expect(sellableUnits({ inventory: { onHand: 0, reserved: 0 }, preorder, now })).toBe(6);
  });
});
