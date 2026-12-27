import { createHash, timingSafeEqual } from "node:crypto";

import type { NextRequest } from "next/server";

import { env } from "@/config/env";
import { getDb } from "@/server/db/client";
import { runMaintenance } from "@/server/services/maintenance";
import { paymentProvider } from "@/server/services/payments";

import { crash, failure, success } from "../../_lib/respond";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Called by the host's scheduler. Without `CRON_SECRET` there is no such route. */
export async function GET(request: NextRequest): Promise<Response> {
  const secret = env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return failure(404, "NOT_FOUND", "Not found.");
  }
  try {
    return success(await runMaintenance(await getDb(), paymentProvider(), new Date()));
  } catch (error) {
    return crash("maintenance.failed", error, "Maintenance did not finish.");
  }
}
