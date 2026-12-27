// The checkout's three calls. They run from event handlers only.
import { errorBody, type ErrorCode } from "@/contracts/api";
import type { CartView } from "@/contracts/cart";
import {
  checkoutErrorDetails,
  startResponse,
  summaryResponse,
  type CheckoutSource,
  type Started,
  type StartRequest,
} from "@/contracts/checkout";

export class CheckoutError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details: { cart?: CartView | undefined; sku?: string | undefined; token?: string | undefined } = {},
  ) {
    super(code);
  }
}

async function read(response: Response): Promise<unknown> {
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body;
  const failed = errorBody.safeParse(body);
  if (!failed.success) throw new CheckoutError("INTERNAL");
  const details = checkoutErrorDetails.safeParse(failed.data.error.details);
  throw new CheckoutError(failed.data.error.code, details.success ? details.data : {});
}

const json = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body),
});

export async function fetchSummary(
  source: CheckoutSource,
  place: { state?: string | undefined; country?: string | undefined },
): Promise<CartView> {
  const query = new URLSearchParams({ source });
  if (place.state) query.set("state", place.state);
  if (place.country) query.set("country", place.country);
  return summaryResponse.parse(await read(await fetch(`/api/checkout?${query}`))).data;
}

export async function startPayment(request: StartRequest, key: string): Promise<Started> {
  const response = await fetch("/api/checkout", json(request, { "Idempotency-Key": key }));
  return startResponse.parse(await read(response)).data;
}

export async function sendDemoPayment(token: string, outcome: "approve" | "decline"): Promise<void> {
  await read(await fetch("/api/checkout/demo", json({ token, outcome })));
}
