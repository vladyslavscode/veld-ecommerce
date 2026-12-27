import { describe, expect, it } from "vitest";

import { availability, type Availability } from "@/domain/availability";
import { frameDiagonal, MOUNT_FORMATS, sku } from "@/domain/catalog";
import { checkBuild, isBlocked, type BuildPart, type IssueCode } from "@/domain/compatibility";
import { quote } from "@/domain/pricing";
import { SEED_PRODUCTS, SEED_STATES } from "@/server/db/seed-data";
import { findParts, findProductBySlug, listProducts } from "@/server/repositories/catalog";
import { getStock } from "@/server/repositories/inventory";
import { findPromotion } from "@/server/repositories/promotion";

import { NOW, seededDatabase } from "./database";

const db = seededDatabase();

describe("seeded catalog", () => {
  it("has the planned products and variants", async () => {
    const entries = await listProducts(db());
    const count = (category: string) => entries.filter((e) => e.product.category === category).length;

    expect(entries).toHaveLength(24);
    expect(["body", "lens", "back", "viewfinder", "accessory"].map(count)).toEqual([3, 7, 5, 4, 5]);
    const variants = entries.flatMap((entry) => entry.variants);
    expect(variants.length).toBeGreaterThanOrEqual(55);
    expect(variants.length).toBeLessThanOrEqual(65);
    expect(new Set(variants.map((v) => v.sku)).size).toBe(variants.length);
  });

  it("finds a product by slug", async () => {
    const found = await findProductBySlug(db(), "80mm-f28-standard");

    expect(found?.product).toMatchObject({ category: "lens", compatibility: { mount: "V1", imageCircleMm: 105 } });
    expect(found?.variants.map((v) => v.sku)).toEqual(["LN-80-BLK", "LN-80-SLV", "LN-80-BRS"]);
    expect(await findProductBySlug(db(), "nothing")).toBeNull();
  });

  it("gives every body formats its mount allows", async () => {
    for (const { product } of await listProducts(db())) {
      if (product.category !== "body") continue;
      const allowed = MOUNT_FORMATS[product.compatibility.mount];
      expect(product.compatibility.formats.filter((f) => !allowed.includes(f))).toEqual([]);
    }
  });

  it("produces every compatibility issue, and a usable build for every lens", async () => {
    const entries = await listProducts(db());
    const parts = (category: string): BuildPart[] =>
      entries
        .filter((e) => e.product.category === category)
        .map((e) => ({ product: e.product, variant: e.variants[0]! }));
    const bodies = parts("body");
    const backs = parts("back");
    const finders = parts("viewfinder");
    const seen = new Set<IssueCode>();

    for (const lens of parts("lens")) {
      let usable = false;
      for (const body of bodies) {
        for (const back of backs) {
          const issues = checkBuild([body, lens, back]);
          if (!isBlocked(issues)) usable = true;
          for (const finder of finders) {
            for (const issue of checkBuild([body, lens, back, finder])) seen.add(issue.code);
          }
        }
      }
      expect(usable, lens.product.name).toBe(true);
    }

    expect([...seen].sort()).toEqual([
      "FORMAT_UNSUPPORTED",
      "IMAGE_CIRCLE_TOO_SMALL",
      "MOUNT_MISMATCH",
      "VIEWFINDER_COVERAGE",
      "VIGNETTING_RISK",
    ]);
    expect(frameDiagonal("4x5")).toBeGreaterThan(150);
  });

  it("covers every availability state", async () => {
    const all = SEED_PRODUCTS.flatMap((p) => p.variants.map((v) => sku(v.sku)));
    const stock = await getStock(db(), all, NOW);
    const states = new Map(all.map((id) => [id, availability({ ...stock.get(id)!, now: NOW })]));
    const status = (id: string): Availability["status"] => states.get(sku(id))!.status;

    expect(new Set([...states.values()].map((s) => s.status))).toEqual(
      new Set<Availability["status"]>([
        "in_stock",
        "low_stock",
        "preorder",
        "drop_upcoming",
        "drop_live",
        "reserved_out",
        "sold_out",
      ]),
    );
    expect(status(SEED_STATES.liveDrop)).toBe("drop_live");
    expect(status(SEED_STATES.upcomingDrop)).toBe("drop_upcoming");
    expect(status(SEED_STATES.preorder)).toBe("preorder");
    expect(status(SEED_STATES.held)).toBe("reserved_out");
  });

  it("returns parts a quote can price", async () => {
    const skus = [sku("BD-M9-BLK"), sku("LN-80-BLK"), sku("BK-69-BLK"), sku("NO-SUCH")];
    const parts = await findParts(db(), skus);
    expect([...parts.keys()].sort()).toEqual(skus.slice(0, 3).sort());

    const result = quote({
      lines: [...parts.values()].map((part) => ({ ...part, qty: 1, buildId: "a", isDrop: false })),
      destination: { region: "US" },
      now: NOW,
    });
    expect(result).toMatchObject({ ok: true, value: { subtotal: { amount: 407_000 }, buildDiscount: { amount: 20_350 } } });
  });

  it("reads promotions back, whatever the case of the code", async () => {
    expect(await findPromotion(db(), " film10 ")).toMatchObject({
      code: "FILM10",
      effect: { type: "percent", percent: 10 },
      excludeDrops: true,
    });
    expect(await findPromotion(db(), "DARKSLIDE")).toMatchObject({ regions: ["US", "UK"] });
    expect(await findPromotion(db(), "NOPE")).toBeNull();
  });
});
describe("catalog query", () => {
  const slugs = async (query: Parameters<typeof listProducts>[1]) =>
    (await listProducts(db(), query)).map((entry) => entry.product.slug);

  it("matches every word against names, specs and variant options", async () => {
    expect(await slugs({ search: "raw brass" })).toEqual(["80mm-f28-standard"]);
    expect(await slugs({ search: "  PENTAPRISM " })).toEqual(["prism-finder"]);
    expect(await slugs({ search: "brass field" })).toEqual([]);
  });

  it("treats wildcard characters as text", async () => {
    expect(await slugs({ search: "%" })).toEqual([]);
    expect(await slugs({ search: "_" })).toEqual([]);
    expect(await slugs({ search: "\\" })).toEqual([]);
  });

  it("keeps only parts that work with the format", async () => {
    const found = await slugs({ formats: ["4x5"] });

    expect(found).toContain("f45-field-body");
    expect(found).toContain("instant-back-4x5");
    // 158 mm covers the 153 mm diagonal; no V1 lens goes on a 4x5 body.
    expect(found).toContain("90mm-f68-wide-field");
    expect(found).not.toContain("150mm-f4-portrait");
    expect(found).not.toContain("leather-strap");
  });

  it("combines category and mount", async () => {
    expect(await slugs({ category: "body", mounts: ["V2"] })).toEqual(["f45-field-body"]);
  });

  it("sorts by the lowest price of the currency", async () => {
    const entries = await listProducts(db(), { sort: "price-desc", currency: "GBP" });
    const lowest = entries.map((entry) => Math.min(...entry.variants.map((v) => v.prices.GBP)));

    expect(lowest).toEqual([...lowest].sort((a, b) => b - a));
    expect(entries).toHaveLength(24);
  });
});
