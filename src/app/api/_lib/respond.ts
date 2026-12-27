import type { ErrorBody, ErrorCode } from "@/contracts/api";
import { log } from "@/server/observability/log";
import { reportError } from "@/server/observability/report";

const headers = { "Cache-Control": "no-store" };

export const success = (data: unknown): Response => Response.json({ data }, { headers });

export function failure(
  status: number,
  code: ErrorCode,
  message: string,
  details?: unknown,
  requestId: string = crypto.randomUUID(),
): Response {
  // Every error a caller sees can be found by its id.
  log(status < 500 ? "info" : "error", "api.error", { requestId, status, code });
  const body: ErrorBody = {
    error: { code, message, requestId, ...(details !== undefined && { details }) },
  };
  return Response.json(body, { status, headers });
}

/** Something broke: logged under the same `requestId` the caller is given. */
export async function crash(event: string, error: unknown, message: string): Promise<Response> {
  const requestId = crypto.randomUUID();
  await reportError(event, error, { requestId });
  return failure(500, "INTERNAL", message, undefined, requestId);
}
