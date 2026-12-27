import type { ErrorBody, ErrorCode } from "@/contracts/api";

const headers = { "Cache-Control": "no-store" };

export const success = (data: unknown): Response => Response.json({ data }, { headers });

export function failure(status: number, code: ErrorCode, message: string, details?: unknown): Response {
  const body: ErrorBody = {
    error: { code, message, requestId: crypto.randomUUID(), ...(details !== undefined && { details }) },
  };
  return Response.json(body, { status, headers });
}
