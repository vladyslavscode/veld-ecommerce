import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import type { CartAction } from "@/contracts/cart";
import type { CartId } from "@/domain/cart";
import type { Region } from "@/domain/tax";
import { variants } from "@/server/db/schema";
import { changeCart, readCart } from "@/server/services/cart";

import { NOW, seededDatabase } from "./database";

const db = seededDatabase();

let requests = 0;
const change = (
  id: CartId | null,
  version: number,
  action: CartAction,
  { region = "US" as Region, requestKey = `request-${++requests}` } = {},
) => changeCart(db(), { id, version, action, region, requestKey, now: NOW });

const add = (sku: string, qty = 1): CartAction => ({ type: "add", sku, qty });

async function started(sku = "BD-M6-BLK") {
  const result = await change(null, 0, add(sku));
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

describe("cart service", () => {
  it("reads no cart as an empty one", async () => {
    expect(await readCart(db(), null, "US", NOW)).toMatchObject({ version: 0, count: 0, lines: [], total: 0 });
  });

  it("creates the cart with the first line and prices it on the server", async () => {
    const { id, view } = await started();
    expect(view).toMatchObject({ version: 2, count: 1, currency: "USD", subtotal: 165_000, stockChecked: true });
    expect(await readCart(db(), id, "UK", NOW)).toMatchObject({ currency: "GBP", taxIncluded: true });
  });

  it("applies a repeated request once", async () => {
    const { id, view } = await started();
    const once = await change(id, view.version, add("BD-M6-BLK"), { requestKey: "same-key-1" });
    const again = await change(id, view.version, add("BD-M6-BLK"), { requestKey: "same-key-1" });
    expect(once).toMatchObject({ ok: true, value: { view: { count: 2 } } });
    expect(again).toEqual(once);
  });

  it("refuses a change based on an old version and returns the cart as it is", async () => {
    const { id, view } = await started();
    await change(id, view.version, add("BD-M6-BLK"));
    const stale = await change(id, view.version, { type: "remove", sku: "BD-M6-BLK" });
    expect(stale).toMatchObject({ ok: false, error: { code: "VERSION_CONFLICT", view: { count: 2 } } });
  });

  it("refuses more than the stock and more than a drop allows", async () => {
    const { id, view } = await started("LN-75-SLV");
    const tooMany = await change(id, view.version, { type: "setQty", sku: "LN-75-SLV", qty: 3 });
    expect(tooMany).toMatchObject({ ok: false, error: { code: "OUT_OF_STOCK" } });

    const drop = await change(id, view.version, add("LN-80-BRS", 3));
    expect(drop).toMatchObject({ ok: false, error: { code: "LIMIT_EXCEEDED" } });
  });

  it.each(["LN-150-SLV", "BD-M9-YEL", "BK-45I-BLK"])("does not add %s, which cannot be bought now", async (sku) => {
    expect(await change(null, 0, add(sku))).toMatchObject({ ok: false, error: { code: "OUT_OF_STOCK" } });
  });

  it("refuses an unknown item and an unknown code", async () => {
    expect(await change(null, 0, add("NOPE"))).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    const code = await change(null, 0, { type: "promo", code: "NOPE" });
    expect(code).toMatchObject({ ok: false, error: { code: "PROMO_INVALID" } });
  });

  it("applies one code, says why another is not applied, and removes it", async () => {
    const { id, view } = await started();
    const applied = await change(id, view.version, { type: "promo", code: " film10 " });
    expect(applied).toMatchObject({
      ok: true,
      value: { view: { promo: { status: "applied", code: "FILM10" }, promoDiscount: 16_500 } },
    });
    if (!applied.ok) return;
    const removed = await change(id, applied.value.view.version, { type: "promo", code: null });
    expect(removed).toMatchObject({ ok: true, value: { view: { promo: { status: "none" }, promoDiscount: 0 } } });

    const small = await started("AC-STRAP-TAN");
    const rejected = await change(small.id, small.view.version, { type: "promo", code: "FREESHIP" });
    expect(rejected).toMatchObject({
      ok: true,
      value: { view: { promo: { status: "rejected", reason: "minimum" } } },
    });
  });

  it("marks a preorder line with its ship window", async () => {
    const { view } = await started("BD-F45-SLV");
    expect(view.lines[0]?.shipWindow).not.toBeNull();
  });

  it("keeps a line whose price changed and reports the old price", async () => {
    const { id } = await started("BD-M6-SLV");
    await db().update(variants).set({ priceUsd: 180_000 }).where(eq(variants.sku, "BD-M6-SLV"));
    const view = await readCart(db(), id, "US", NOW);
    expect(view.lines[0]).toMatchObject({ unitPrice: 180_000, was: 165_000, qty: 1 });
  });
});

describe("adding a configured build", () => {
  const PARTS = ["BD-M9-BLK", "LN-80-BLK", "BK-66-BLK"];
  const build = (parts: string[]): CartAction => ({ type: "addBuild", parts });

  it("adds the parts under one build id with 5% off them", async () => {
    const result = await change(null, 0, build([...PARTS, "AC-STRAP-TAN"]));
    if (!result.ok) throw new Error(result.error.code);
    const { lines, buildDiscount, count } = result.value.view;
    expect(count).toBe(4);
    expect(new Set(lines.map((line) => line.buildId)).size).toBe(1);
    expect(lines[0]?.buildId).toBeDefined();
    // 5% of $2,100 + $1,450 + $480; the strap is not part of the set.
    expect(buildDiscount).toBe(20_150);
  });

  it("keeps a second build apart and applies a repeated request once", async () => {
    const first = await change(null, 0, build(PARTS));
    if (!first.ok) throw new Error(first.error.code);
    const { id, view } = first.value;
    const second = await change(id, view.version, build(PARTS), { requestKey: "build-again" });
    const repeated = await change(id, view.version, build(PARTS), { requestKey: "build-again" });
    expect(second).toMatchObject({ ok: true, value: { view: { count: 6, buildDiscount: 40_300 } } });
    expect(repeated).toEqual(second);
  });

  it.each([
    ["parts that do not fit", ["BD-M9-BLK", "LN-135-BLK", "BK-66-BLK"], "INCOMPATIBLE_BUILD"],
    ["no back", ["BD-M9-BLK", "LN-80-BLK", "VF-PR-BLK"], "VALIDATION"],
    ["a part twice", [...PARTS, "AC-STRAP-TAN", "AC-STRAP-TAN"], "VALIDATION"],
    ["an unknown part", ["BD-M9-BLK", "LN-80-BLK", "NOPE"], "NOT_FOUND"],
    ["a part out of stock", ["BD-M9-BLK", "LN-150-SLV", "BK-66-BLK"], "OUT_OF_STOCK"],
  ])("refuses %s and adds nothing", async (_, parts, code) => {
    expect(await change(null, 0, build(parts))).toMatchObject({ ok: false, error: { code, view: { count: 0 } } });
  });
});
