import { z } from "zod";

import type { Region } from "@/domain/tax";

export const regionSchema = z.enum(["US", "UK", "EU"]) satisfies z.ZodType<Region>;

export const DEFAULT_REGION: Region = "US";

/** Cookies are untrusted: anything unknown means the default region. */
export function parseRegion(value: unknown): Region {
  return regionSchema.catch(DEFAULT_REGION).parse(value);
}
