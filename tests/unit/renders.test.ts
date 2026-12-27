import { existsSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { renderName } from "@/domain/catalog";
import { SEED_PRODUCTS } from "@/server/db/seed-data";
import { SHOTS } from "@/three/catalog";

const needed = new Set(
  SEED_PRODUCTS.flatMap((product) => product.variants.map((variant) => renderName(product.slug, variant.options))),
);

describe("catalog renders", () => {
  it("has a shot for every look in the catalog and no other", () => {
    expect(Object.keys(SHOTS).sort()).toEqual([...needed].sort());
  });

  it("has every shot rendered into public/products", () => {
    expect([...needed].filter((name) => !existsSync(`public/products/${name}.jpg`))).toEqual([]);
    expect(readdirSync("public/products")).toHaveLength(needed.size);
  });
});
