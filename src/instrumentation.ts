import type { Instrumentation } from "next";

/** A bad environment stops the server at start, not at the first request. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("@/config/env");
}

/** `routePath` is the file route, so an order's secret token never reaches the log. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("@/server/observability/report");
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : "";
  await reportError("request.error", error, {
    requestId: crypto.randomUUID(),
    method: request.method,
    route: context.routePath,
    type: context.routeType,
    ...(digest && { digest }),
  });
};
