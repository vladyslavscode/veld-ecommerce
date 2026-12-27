import "server-only";

import { createHash } from "node:crypto";

import type { Db } from "../db/client";
import { countHit } from "../repositories/rate-limit";

const MINUTE = 60_000;

/**
 * Per client address and fixed window. Generous for a shopper, small for a
 * script: each one guards rows or stock that cost nothing to take.
 */
export const RATE_LIMITS = {
  cartChange: { max: 120, windowMs: MINUTE },
  newCart: { max: 100, windowMs: 60 * MINUTE },
  promo: { max: 30, windowMs: 10 * MINUTE },
  checkout: { max: 20, windowMs: 10 * MINUTE },
  buyNow: { max: 30, windowMs: 10 * MINUTE },
  demoPayment: { max: 40, windowMs: 10 * MINUTE },
  vitals: { max: 600, windowMs: MINUTE },
} as const;

export type RateLimitName = keyof typeof RATE_LIMITS;

/** Seconds until the client may try again, or `null` when this request is allowed. */
export async function retryAfter(db: Db, name: RateLimitName, client: string, now: Date): Promise<number | null> {
  const { max, windowMs } = RATE_LIMITS[name];
  const start = Math.floor(now.getTime() / windowMs) * windowMs;
  // The address itself is not stored.
  const who = createHash("sha256").update(client).digest("base64url");
  const hits = await countHit(db, `${name}:${who}`, new Date(start));
  return hits > max ? Math.ceil((start + windowMs - now.getTime()) / 1000) : null;
}
