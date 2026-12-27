import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { quote, type QuoteInput, type QuoteLine } from "@/domain/pricing";
import type { Destination } from "@/domain/tax";

import { accessory, back, body, lens, line, NOW, promotion } from "./fixtures";

function run(input: Partial<QuoteInput> & { lines: readonly QuoteLine[] }) {
  const result = quote({ destination: { region: "US", state: "CA" }, now: NOW, ...input });
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

const set = (buildId = "b1") => [
  line(body("V1", ["6x6", "6x9"], 200_000), { buildId }),
  line(lens(120, "V1", 80, 100_000), { buildId }),
  line(back("6x9", 60_000), { buildId }),
];

describe("quote", () => {
  it("takes 5% off a complete build only", () => {
    expect(run({ lines: set() }).buildDiscount.amount).toBe(18_000);
    expect(run({ lines: set().slice(0, 2) }).buildDiscount.amount).toBe(0);
    expect(run({ lines: set().map(({ product, variant }) => line({ product, variant })) }).buildDiscount.amount).toBe(0);
  });

  it("gives no build discount to incompatible parts", () => {
    const [b, , k] = set();
    const wrong = line(lens(200, "V2"), { buildId: "b1" });
    expect(run({ lines: [b!, wrong, k!] }).buildDiscount.amount).toBe(0);
  });

  it("discounts whole sets, not spare parts or accessories", () => {
    const [b, l, k] = set();
    const lines = [{ ...b!, qty: 2 }, l!, k!, line(accessory(5_000), { buildId: "b1" })];
    const result = run({ lines });
    expect(result.buildDiscount.amount).toBe(18_000);
    expect(result.lines[3]?.buildDiscount.amount).toBe(0);
  });

  it("applies the promo after the build discount and skips drops", () => {
    const lines = [...set(), line(accessory(50_000), { isDrop: true })];
    const result = run({ lines, promotion: promotion() });
    expect(result.promo).toEqual({ status: "applied", code: "FILM10" });
    expect(result.promoDiscount.amount).toBe(34_200);
    expect(result.lines[3]?.promoDiscount.amount).toBe(0);
  });

  it("keeps the quote when a promo is rejected", () => {
    const result = run({ lines: set(), promotion: promotion({ regions: ["UK"] }) });
    expect(result.promo).toEqual({ status: "rejected", code: "FILM10", reason: "region" });
    expect(result.promoDiscount.amount).toBe(0);
  });

  it("adds US tax on goods and shipping", () => {
    const result = run({ lines: [line(accessory(10_000, 400))] });
    expect(result.shipping.amount).toBe(900);
    expect(result.shippingTax.amount).toBe(65);
    expect(result.tax.amount).toBe(725 + 65);
    expect(result.total.amount).toBe(10_000 + 900 + 790);
  });

  it("keeps the EU price and changes only the VAT inside it", () => {
    const totals = (destination: Destination) => run({ lines: set(), destination });
    const german = totals({ region: "EU", country: "DE" });
    const swedish = totals({ region: "EU", country: "SE" });
    expect(german.total).toEqual(swedish.total);
    expect(swedish.tax.amount).toBeGreaterThan(german.tax.amount);
  });

  it("checks the free shipping threshold after discounts", () => {
    const lines = [line(accessory(260_000, 400))];
    expect(run({ lines }).shipping.amount).toBe(0);
    expect(run({ lines, promotion: promotion() }).shipping.amount).toBe(900);
  });

  it("waives shipping with a free_shipping code", () => {
    const result = run({ lines: set(), promotion: promotion({ effect: { type: "free_shipping" } }) });
    expect(result.promo.status).toBe("applied");
    expect(result.shipping.amount).toBe(0);
  });

  it("handles an empty cart and rejects bad quantities", () => {
    expect(run({ lines: [] }).total.amount).toBe(0);
    const bad = quote({ lines: [line(accessory(), { qty: 0 })], destination: { region: "UK" }, now: NOW });
    expect(bad.ok ? null : bad.error.code).toBe("VALIDATION");
  });
});

const items = [body("V1", ["6x6", "6x9"], 199_999), lens(120, "V1", 80, 100_001), back("6x9", 33_333), accessory(1, 90)];

const anyLine = fc
  .record({
    item: fc.constantFrom(...items),
    qty: fc.integer({ min: 1, max: 5 }),
    buildId: fc.option(fc.constantFrom("a", "b"), { nil: undefined }),
    isDrop: fc.boolean(),
  })
  .map(({ item, buildId, ...rest }) => line(item, buildId === undefined ? rest : { ...rest, buildId }));

const anyInput: fc.Arbitrary<QuoteInput> = fc
  .record({
    lines: fc.array(anyLine, { maxLength: 12 }),
    destination: fc.constantFrom<Destination>(
      { region: "US" },
      { region: "US", state: "NJ" },
      { region: "UK" },
      { region: "EU", country: "SE" },
    ),
    effect: fc.option(
      fc.oneof(
        fc.integer({ min: 1, max: 100 }).map((percent) => ({ type: "percent" as const, percent })),
        fc.integer({ min: 1, max: 5_000_000 }).map((n) => ({ type: "fixed" as const, amounts: { USD: n, GBP: n, EUR: n } })),
        fc.constant({ type: "free_shipping" as const }),
      ),
      { nil: undefined },
    ),
  })
  .map(({ lines, destination, effect }) => ({
    lines,
    destination,
    now: NOW,
    ...(effect && { promotion: promotion({ effect }) }),
  }));

describe("quote properties", () => {
  it("adds up to the cent and is never negative", () => {
    fc.assert(
      fc.property(anyInput, (input) => {
        const q = run(input);
        const total = (key: "buildDiscount" | "promoDiscount" | "net" | "tax") =>
          q.lines.reduce((acc, l) => acc + l[key].amount, 0);

        expect(total("buildDiscount")).toBe(q.buildDiscount.amount);
        expect(total("promoDiscount")).toBe(q.promoDiscount.amount);
        expect(total("net")).toBe(q.subtotal.amount - q.buildDiscount.amount - q.promoDiscount.amount);
        expect(total("tax") + q.shippingTax.amount).toBe(q.tax.amount);
        expect(q.total.amount).toBe(total("net") + q.shipping.amount + (q.taxIncluded ? 0 : q.tax.amount));
        for (const l of q.lines) expect(Math.min(l.net.amount, l.tax.amount)).toBeGreaterThanOrEqual(0);
        expect(q.total.amount).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it("is deterministic and leaves its input alone", () => {
    fc.assert(
      fc.property(anyInput, (input) => {
        const before = structuredClone(input);
        expect(quote(input)).toEqual(quote(input));
        expect(input).toEqual(before);
      }),
    );
  });
});
