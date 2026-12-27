import type { NextRequest } from "next/server";

import { getDb } from "@/server/db/client";
import { errorText, log } from "@/server/observability/log";
import { retryAfter, type RateLimitName } from "@/server/services/rate-limit";

import { clientAddress } from "./request";
import { failure } from "./respond";

/** A 429 to send back, or `null` to go on. */
export async function limited(request: NextRequest, name: RateLimitName): Promise<Response | null> {
  try {
    const seconds = await retryAfter(await getDb(), name, clientAddress(request), new Date());
    if (seconds === null) return null;
    log("warn", "rate_limit.refused", { limit: name });
    const response = failure(429, "RATE_LIMITED", "Too many requests. Wait a moment and try again.");
    response.headers.set("Retry-After", String(seconds));
    return response;
  } catch (error) {
    // A broken counter must not close the shop.
    log("error", "rate_limit.failed", { limit: name, error: errorText(error) });
    return null;
  }
}
