import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

const config = z
  .object({ crons: z.array(z.object({ path: z.string(), schedule: z.string() })) })
  .parse(JSON.parse(readFileSync("vercel.json", "utf8")));

describe("Vercel cron", () => {
  it("calls the maintenance route, which exists", () => {
    expect(config.crons.map((cron) => cron.path)).toEqual(["/api/cron/maintenance"]);
    expect(existsSync("src/app/api/cron/maintenance/route.ts")).toBe(true);
  });

  // The Hobby plan refuses to deploy anything that runs more often than daily.
  it("runs once a day", () => {
    for (const { schedule } of config.crons) expect(schedule).toMatch(/^\d{1,2} \d{1,2} \* \* \*$/);
  });
});
