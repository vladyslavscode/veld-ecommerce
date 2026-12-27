import { describe, expect, it } from "vitest";

import { money } from "@/domain/money";
import { merchandiseDiscount, normalizeCode, validatePromotion } from "@/domain/promotions";
import { shippingCost } from "@/domain/shipping";
import { taxOn, taxRule } from "@/domain/tax";

import { NOW, promotion } from "./fixtures";

const usd = (amount: number) => money(amount, "USD");

describe("promotions", () => {
  const check = (overrides: Parameters<typeof promotion>[0], subtotal = 10_000, now = NOW) => {
    const result = validatePromotion(promotion(overrides), { now, region: "US", eligibleSubtotal: usd(subtotal) });
    return result.ok ? "ok" : result.error;
  };

  it("checks dates, region, items and minimum", () => {
    expect(check({})).toBe("ok");
    expect(check({}, 10_000, new Date("2025-12-31T23:59:59Z"))).toBe("not_started");
    expect(check({}, 10_000, new Date("2027-01-01T00:00:00Z"))).toBe("expired");
    expect(check({ regions: ["UK"] })).toBe("region");
    expect(check({}, 0)).toBe("no_eligible_items");
    expect(check({ minimum: { USD: 20_000, GBP: 1, EUR: 1 } })).toBe("minimum");
  });

  it("never discounts more than the goods are worth", () => {
    const effect = { type: "fixed", amounts: { USD: 50_000, GBP: 1, EUR: 1 } } as const;
    expect(merchandiseDiscount(effect, usd(10_000))).toEqual(usd(10_000));
  });

  it("normalizes codes", () => {
    expect(normalizeCode("  film10 ")).toBe("FILM10");
  });
});

describe("shipping", () => {
  it("charges by weight tier and per started kilogram above", () => {
    expect(shippingCost("US", 500, usd(1000)).amount).toBe(900);
    expect(shippingCost("US", 501, usd(1000)).amount).toBe(1600);
    expect(shippingCost("US", 6001, usd(1000)).amount).toBe(2800 + 2 * 500);
  });

  it("is free from the threshold and for an empty parcel", () => {
    expect(shippingCost("US", 3000, usd(250_000)).amount).toBe(0);
    expect(shippingCost("US", 3000, usd(249_999)).amount).toBe(2800);
    expect(shippingCost("US", 0, usd(0)).amount).toBe(0);
  });
});

describe("tax", () => {
  it("adds US state tax and extracts VAT", () => {
    expect(taxOn(usd(10_000), taxRule({ region: "US", state: "NJ" })).amount).toBe(663);
    expect(taxOn(money(11_900, "EUR"), taxRule({ region: "EU", country: "DE" })).amount).toBe(1900);
  });

  it("is unknown until the address is", () => {
    expect(taxRule({ region: "US" }).rate).toBeNull();
    expect(taxRule({ region: "EU" })).toEqual({ included: true, rate: null });
  });
});
