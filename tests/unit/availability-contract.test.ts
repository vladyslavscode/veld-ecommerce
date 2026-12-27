import { describe, expect, it } from "vitest";

import { availabilityQuery, availabilityResponse } from "@/contracts/availability";

describe("availability contract", () => {
  it("splits the SKU list", () => {
    expect(availabilityQuery.parse({ skus: "A,,B" }).skus).toEqual(["A", "B"]);
  });

  it("rejects an empty or oversized list", () => {
    expect(availabilityQuery.safeParse({}).success).toBe(false);
    expect(availabilityQuery.safeParse({ skus: "," }).success).toBe(false);
    expect(availabilityQuery.safeParse({ skus: Array(21).fill("A").join(",") }).success).toBe(false);
  });

  it("turns the dates of a response back into dates", () => {
    const sent = { data: { A: { status: "drop_upcoming", startsAt: new Date("2027-01-03T12:00:00Z") } } };
    expect(availabilityResponse.parse(JSON.parse(JSON.stringify(sent)))).toEqual(sent);
  });
});
