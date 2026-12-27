import { describe, expect, it } from "vitest";

import { frameDiagonal } from "@/domain/catalog";
import { checkBuild, isBlocked, type BuildPart } from "@/domain/compatibility";

import { back, body, finder, lens } from "./fixtures";

const codes = (parts: BuildPart[]) => checkBuild(parts).map((issue) => `${issue.severity}:${issue.code}`);

describe("checkBuild", () => {
  it("accepts a matching system and a partial one", () => {
    expect(codes([body(), lens(), back(), finder(90)])).toEqual([]);
    expect(codes([lens()])).toEqual([]);
  });

  it("blocks a wrong mount and an unsupported format", () => {
    expect(codes([body("V1"), lens(200, "V2")])).toEqual(["block:MOUNT_MISMATCH"]);
    expect(codes([body("V1"), back("4x5")])).toEqual(["block:FORMAT_UNSUPPORTED"]);
  });

  it("blocks a small image circle and warns under 5% margin", () => {
    const diagonal = frameDiagonal("6x9");
    expect(codes([lens(diagonal - 0.1), back("6x9")])).toEqual(["block:IMAGE_CIRCLE_TOO_SMALL"]);
    expect(codes([lens(diagonal), back("6x9")])).toEqual(["warn:VIGNETTING_RISK"]);
    expect(codes([lens(diagonal * 1.05), back("6x9")])).toEqual([]);
  });

  it("warns when the finder is narrower than the lens", () => {
    const issues = checkBuild([lens(200, "V1", 45), back("6x9"), finder(60)]);
    expect(issues.map((i) => i.code)).toEqual(["VIEWFINDER_COVERAGE"]);
    expect(isBlocked(issues)).toBe(false);
  });

  it("names the parts and a way out", () => {
    const [issue] = checkBuild([body("V1"), lens(200, "V2")]);
    expect(issue?.parts).toEqual(["body-V1-std", "lens-80-V2-std"]);
    expect(issue?.fix).toBe("Choose a V1 lens.");
  });
});
