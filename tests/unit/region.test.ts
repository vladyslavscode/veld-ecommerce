import { describe, expect, it } from "vitest";

import { parseRegion } from "@/contracts/region";

describe("parseRegion", () => {
  it("keeps a known region", () => {
    expect(parseRegion("UK")).toBe("UK");
    expect(parseRegion("EU")).toBe("EU");
  });

  it("falls back to US for a missing or unknown value", () => {
    for (const value of [undefined, "", "uk", "FR", "<script>"]) expect(parseRegion(value)).toBe("US");
  });
});
