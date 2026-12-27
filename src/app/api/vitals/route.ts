import type { NextRequest } from "next/server";

import { vital } from "@/contracts/vitals";
import { log } from "@/server/observability/log";

import { limited } from "../_lib/limit";
import { sameOrigin } from "../_lib/request";
import { failure } from "../_lib/respond";

export async function POST(request: NextRequest): Promise<Response> {
  if (!sameOrigin(request)) return failure(403, "VALIDATION", "Requests must come from this site.");
  // Over the limit the measurement is dropped quietly: a 429 would only put a
  // network error in the visitor's console.
  if (await limited(request, "vitals")) return new Response(null, { status: 204 });
  const body = vital.safeParse(await request.json().catch(() => null));
  if (!body.success) return failure(400, "VALIDATION", "Send one measurement.");
  log("info", "web_vital", body.data);
  return new Response(null, { status: 204 });
}
