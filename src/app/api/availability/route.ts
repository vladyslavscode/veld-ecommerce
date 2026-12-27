import type { NextRequest } from "next/server";

import type { ErrorBody, ErrorCode } from "@/contracts/api";
import { availabilityQuery } from "@/contracts/availability";
import { sku } from "@/domain/catalog";
import { getAvailability } from "@/server/services/catalog";

const noStore = { "Cache-Control": "no-store" };

function failure(status: number, code: ErrorCode, message: string): Response {
  const body: ErrorBody = { error: { code, message, requestId: crypto.randomUUID() } };
  return Response.json(body, { status, headers: noStore });
}

export async function GET(request: NextRequest): Promise<Response> {
  const query = availabilityQuery.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return failure(400, "VALIDATION", "Pass between 1 and 20 SKUs as ?skus=A,B.");

  const stock = await getAvailability(query.data.skus.map(sku), new Date());
  if (!stock) return failure(503, "INTERNAL", "Stock could not be read.");

  return Response.json({ data: Object.fromEntries(stock) }, { headers: noStore });
}
