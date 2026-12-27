import { describe, expect, it } from "vitest";

import { buildShapeError, candidateIssues } from "@/domain/build";

import { accessory, back, body, finder, lens } from "./fixtures";

describe("candidateIssues", () => {
  const codes = (issues: ReturnType<typeof candidateIssues>) => issues.map((issue) => issue.code);

  it("rules a part out against the body and the other chosen parts", () => {
    const selected = [body("V1"), lens(90), back("6x6")];
    expect(codes(candidateIssues(selected, lens(200, "V2")))).toEqual(["MOUNT_MISMATCH"]);
    expect(codes(candidateIssues(selected, back("6x9")))).toEqual(["IMAGE_CIRCLE_TOO_SMALL"]);
  });

  it("never rules out a body", () => {
    expect(candidateIssues([lens(), back()], body("V2", ["4x5"]))).toEqual([]);
  });

  it("ignores a part that no longer fits the body, so the others can be replaced", () => {
    const selected = [body("V2", ["6x9", "4x5"]), lens(90, "V1"), back("6x6")];
    expect(candidateIssues(selected, back("4x5"))).toEqual([]);
    expect(candidateIssues(selected, lens(200, "V2"))).toEqual([]);
  });
});

describe("buildShapeError", () => {
  it("takes one body, lens and back, at most one finder and any accessories", () => {
    expect(buildShapeError([body(), lens(), back(), finder(90), accessory()])).toBeNull();
    expect(buildShapeError([body(), lens()])).not.toBeNull();
    expect(buildShapeError([body(), body(), lens(), back()])).not.toBeNull();
    expect(buildShapeError([body(), lens(), back(), finder(90), finder(60)])).not.toBeNull();
  });
});
