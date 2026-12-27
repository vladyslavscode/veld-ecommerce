import { describe, expect, it } from "vitest";

import { availability, checkDropLimit, type Drop, type PreorderBatch } from "@/domain/availability";

import { NOW } from "./fixtures";

const drop: Drop = {
  startsAt: new Date("2026-06-15T10:00:00Z"),
  endsAt: new Date("2026-06-16T10:00:00Z"),
  allocation: 10,
  perCustomerLimit: 2,
};

const preorder: PreorderBatch = {
  allocation: 20,
  sold: 5,
  reserved: 0,
  shipWindow: { from: new Date("2026-09-01T00:00:00Z"), to: new Date("2026-09-30T00:00:00Z") },
};

const status = (onHand: number, reserved = 0, extra: { drop?: Drop; preorder?: PreorderBatch; now?: Date } = {}) =>
  availability({ inventory: { onHand, reserved }, now: NOW, ...extra }).status;

describe("availability", () => {
  it("reads stock net of reservations", () => {
    expect(status(10)).toBe("in_stock");
    expect(status(10, 7)).toBe("low_stock");
    expect(status(2, 2)).toBe("reserved_out");
    expect(status(0)).toBe("sold_out");
  });

  it("follows the drop window", () => {
    expect(status(10, 0, { drop, now: new Date("2026-06-15T09:59:59Z") })).toBe("drop_upcoming");
    expect(status(10, 0, { drop, now: drop.startsAt })).toBe("drop_live");
    expect(status(10, 10, { drop })).toBe("reserved_out");
    expect(status(10, 0, { drop, now: drop.endsAt })).toBe("sold_out");
  });

  it("offers preorder once stock is gone", () => {
    expect(status(0, 0, { preorder })).toBe("preorder");
    expect(status(0, 0, { preorder: { ...preorder, reserved: 15 } })).toBe("reserved_out");
    expect(status(0, 0, { preorder: { ...preorder, sold: 20 } })).toBe("sold_out");
  });

  it("enforces the per-customer limit", () => {
    expect(checkDropLimit(drop, 2, 0).ok).toBe(true);
    const over = checkDropLimit(drop, 2, 1);
    expect(over.ok ? null : over.error).toMatchObject({ code: "LIMIT_EXCEEDED", remaining: 1 });
  });
});
