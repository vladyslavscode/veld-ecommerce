import { describe, expect, it } from "vitest";

import { productId, sku, type Product, type Variant } from "@/domain/catalog";
import { comparisonRows, MAX_COMPARED, selectForComparison } from "@/domain/comparison";
import { currentDrops, describePhase, dropPhase } from "@/domain/drop";

const drop = { startsAt: new Date("2027-01-02T10:00:00Z"), endsAt: new Date("2027-01-09T10:00:00Z"), allocation: 30, perCustomerLimit: 2 };

describe("drop phase", () => {
  it("opens at the start and closes at the end, both decided by the given time", () => {
    expect(dropPhase(drop, new Date("2027-01-02T09:59:59Z"))).toBe("upcoming");
    expect(dropPhase(drop, drop.startsAt)).toBe("live");
    expect(dropPhase(drop, drop.endsAt)).toBe("ended");
    expect(describePhase(drop, drop.startsAt)).toBe("Open until 9 Jan, 10:00 UTC");
  });

  it("announces open and upcoming drops, earliest first, and no closed one", () => {
    const at = (day: number) => new Date(Date.UTC(2027, 0, day));
    const window = (from: number, to: number) => ({ ...drop, startsAt: at(from), endsAt: at(to) });
    expect(currentDrops([window(20, 25), window(1, 3), window(4, 12)], at(5))).toEqual([window(4, 12), window(20, 25)]);
  });
});

const entry = (id: string, category: "body" | "back", skus: readonly string[], weight = 500) => ({
  product: {
    id: productId(id),
    slug: id,
    name: id,
    status: "active",
    category,
    compatibility: category === "body" ? { mount: "V1", formats: ["6x6"] } : { format: "6x6" },
    specs: [
      { label: "Mount", value: "V1" },
      { label: "Weight", value: "1 g" },
      ...(id === "a" ? [{ label: "Shell", value: "Aluminium" }] : []),
    ],
  } as unknown as Product,
  variants: skus.map(
    (value): Variant => ({
      sku: sku(value),
      productId: productId(id),
      options: {},
      weightGrams: weight,
      prices: { USD: 100_00, GBP: 80_00, EUR: 90_00 },
    }),
  ),
});

const catalog = [
  entry("a", "body", ["A1", "A2"]),
  entry("b", "body", ["B1"], 900),
  entry("c", "back", ["C1"]),
  entry("d", "body", ["D1"]),
  entry("e", "body", ["E1"]),
  entry("f", "body", ["F1"]),
];

describe("comparison", () => {
  it("keeps one category, one version per product and at most four", () => {
    const selection = selectForComparison(["NOPE", "A1", "A2", "A1", "C1", "B1", "D1", "E1", "F1"], catalog);
    expect(selection.items.map((item) => item.variant.sku)).toEqual(["A1", "B1", "D1", "E1"]);
    expect(selection).toMatchObject({ unknown: 1, otherCategory: 1, overLimit: 1 });
    expect(selection.items).toHaveLength(MAX_COMPARED);
  });

  it("marks the rows that differ, fills gaps and takes weight from the version", () => {
    const rows = comparisonRows(selectForComparison(["A1", "B1"], catalog).items, "USD");
    expect(rows.map(({ label, differs }) => [label, differs])).toEqual([
      ["Price", false],
      ["Version", false],
      ["Weight", true],
      ["Mount", false],
      ["Shell", true],
    ]);
    expect(rows.find((row) => row.label === "Shell")?.values).toEqual(["Aluminium", "Not listed"]);
  });
});
