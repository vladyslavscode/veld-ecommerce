import * as z from "zod/mini";

/** One Web Vitals measurement. `path` carries no query and no order token. */
export const vital = z.object({
  name: z.enum(["TTFB", "FCP", "LCP", "CLS", "INP", "FID", "Next.js-hydration", "Next.js-route-change-to-render", "Next.js-render"]),
  value: z.number().check(z.nonnegative(), z.maximum(3_600_000)),
  rating: z.optional(z.enum(["good", "needs-improvement", "poor"])),
  path: z.string().check(z.maxLength(200), z.regex(/^\/[\w\-./[\]]*$/)),
});
