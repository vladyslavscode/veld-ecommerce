import * as z from "zod/mini";

import type { Availability } from "@/domain/availability";

const count = z.int().check(z.nonnegative());
const date = z.coerce.date();

export const availabilitySchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("in_stock") }),
  z.object({ status: z.literal("low_stock"), left: count }),
  z.object({ status: z.literal("preorder"), left: count, shipWindow: z.object({ from: date, to: date }) }),
  z.object({ status: z.literal("drop_upcoming"), startsAt: date }),
  z.object({ status: z.literal("drop_live"), left: count, endsAt: date, perCustomerLimit: count }),
  z.object({ status: z.literal("reserved_out") }),
  z.object({ status: z.literal("sold_out") }),
]) satisfies z.ZodMiniType<Availability>;

export const MAX_SKUS = 20;

/** `?skus=A,B` */
export const availabilityQuery = z.object({
  skus: z.pipe(
    z.pipe(z.string().check(z.maxLength(600)), z.transform((raw) => raw.split(",").filter(Boolean))),
    z.array(z.string().check(z.maxLength(40))).check(z.minLength(1), z.maxLength(MAX_SKUS)),
  ),
});

/** SKUs that do not exist are absent. */
export const availabilityResponse = z.object({ data: z.record(z.string(), availabilitySchema) });
