// The envelope every API response comes in. `zod/mini` because the client parses it too.
import * as z from "zod/mini";

export const errorCode = z.enum([
  "VALIDATION",
  "NOT_FOUND",
  "VERSION_CONFLICT",
  "OUT_OF_STOCK",
  "LIMIT_EXCEEDED",
  "INCOMPATIBLE_BUILD",
  "PROMO_INVALID",
  "PRICE_CHANGED",
  "RESERVATION_EXPIRED",
  "PAYMENT_FAILED",
  "RATE_LIMITED",
  "INTERNAL",
]);

export type ErrorCode = z.infer<typeof errorCode>;

export const errorBody = z.object({
  error: z.object({
    code: errorCode,
    message: z.string(),
    requestId: z.string(),
    details: z.optional(z.unknown()),
  }),
});

export type ErrorBody = z.infer<typeof errorBody>;
