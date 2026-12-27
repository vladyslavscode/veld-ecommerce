import { describe, expect, it } from "vitest";

import { bestAvailability } from "@/domain/availability";
import { catalogHref, loadCatalogState, MAX_QUERY_LENGTH } from "@/features/catalog/url-state";

const defaults = { q: "", mount: [], format: [], stock: null, sort: "featured" };

describe("catalog URL", () => {
  it("falls back to the defaults on junk", () => {
    expect(loadCatalogState({ sort: "up", mount: "V9", format: ",", stock: "1", q: "" })).toEqual(defaults);
  });

  it("keeps the known values in one order", () => {
    expect(loadCatalogState({ mount: "V2,nope,V1,V2" }).mount).toEqual(["V1", "V2"]);
  });

  it("cuts an overlong search", () => {
    expect(loadCatalogState({ q: "a".repeat(500) }).q).toHaveLength(MAX_QUERY_LENGTH);
  });

  it("writes parameters in a fixed order and leaves defaults out", () => {
    const state = loadCatalogState({ sort: "name", stock: "in", format: "4x5", mount: "V2", q: "field" });
    expect(catalogHref(state)).toBe("/shop?q=field&mount=V2&format=4x5&stock=in&sort=name");
    expect(catalogHref(loadCatalogState({}))).toBe("/shop");
  });

  it("leaves out filters the category does not have", () => {
    const state = loadCatalogState({ mount: "V2", format: "4x5", sort: "name" });
    expect(catalogHref(state, "back")).toBe("/shop/backs?format=4x5&sort=name");
    expect(catalogHref(state, "accessory")).toBe("/shop/accessories?sort=name");
  });
});

describe("bestAvailability", () => {
  it("prefers what can be bought now", () => {
    expect(bestAvailability([{ status: "sold_out" }, { status: "low_stock", left: 2 }])?.status).toBe("low_stock");
    expect(bestAvailability([])).toBeUndefined();
  });
});
