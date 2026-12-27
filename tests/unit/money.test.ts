import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { add, allocate, includedRateOf, money, rateOf } from "@/domain/money";

const usd = (amount: number) => money(amount, "USD");

describe("money", () => {
  it("rejects fractions and mixed currencies", () => {
    expect(() => money(1.5, "USD")).toThrow(RangeError);
    expect(() => add(usd(1), money(1, "GBP"))).toThrow(TypeError);
  });

  it("rounds rates half up", () => {
    expect(rateOf(usd(1000), 72_500).amount).toBe(73);
    expect(includedRateOf(usd(12_000), 200_000).amount).toBe(2000);
  });

  it("allocates leftover units to the largest remainders, earlier first", () => {
    expect(allocate(usd(100), [1, 1, 1]).map((m) => m.amount)).toEqual([34, 33, 33]);
    expect(allocate(usd(10), [1, 2]).map((m) => m.amount)).toEqual([3, 7]);
    expect(allocate(usd(0), [0, 0]).map((m) => m.amount)).toEqual([0, 0]);
    expect(() => allocate(usd(1), [0])).toThrow(RangeError);
  });

  it("allocation adds up exactly and never exceeds a weight it does not have to", () => {
    const input = fc
      .array(fc.integer({ min: 0, max: 100_000_000 }), { minLength: 1, maxLength: 30 })
      .filter((weights) => weights.some((w) => w > 0))
      .chain((weights) =>
        fc.record({ weights: fc.constant(weights), total: fc.integer({ min: 0, max: weights.reduce((a, b) => a + b, 0) }) }),
      );

    fc.assert(
      fc.property(input, ({ weights, total }) => {
        const shares = allocate(usd(total), weights).map((m) => m.amount);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
        shares.forEach((share, i) => {
          expect(share).toBeGreaterThanOrEqual(0);
          expect(share).toBeLessThanOrEqual(weights[i] ?? 0);
        });
      }),
    );
  });
});
