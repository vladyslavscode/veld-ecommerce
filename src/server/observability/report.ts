import "server-only";

import { env } from "@/config/env";

import { errorText, log } from "./log";

/** Where errors go besides the log. */
export interface ErrorReporter {
  report(message: string, context: Readonly<Record<string, string>>): Promise<void>;
}

/** Sentry's envelope endpoint through `fetch`, so no SDK is shipped. */
export function sentryReporter(dsn: string, send: typeof fetch = fetch): ErrorReporter {
  const url = new URL(dsn);
  const project = url.pathname.replace(/^\//, "");
  const endpoint = `${url.protocol}//${url.host}/api/${project}/envelope/?sentry_key=${url.username}&sentry_version=7`;
  return {
    async report(message, context) {
      const id = crypto.randomUUID().replaceAll("-", "");
      const event = { event_id: id, level: "error", platform: "node", message: { formatted: message }, tags: context };
      const body = [{ event_id: id }, { type: "event" }, event].map((part) => JSON.stringify(part)).join("\n");
      await send(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-sentry-envelope" },
        body,
        signal: AbortSignal.timeout(3_000),
      });
    },
  };
}

/** Off unless `SENTRY_DSN` is set. */
const reporter = env.SENTRY_DSN ? sentryReporter(env.SENTRY_DSN) : null;

/**
 * Logs an error and passes it on. `context` holds identifiers and route names
 * only: no emails, addresses, tokens or cart ids.
 */
export async function reportError(
  event: string,
  error: unknown,
  context: Readonly<Record<string, string>> = {},
): Promise<void> {
  const text = errorText(error);
  log("error", event, { ...context, error: text });
  await reporter?.report(`${event}: ${text}`, context).catch((failed: unknown) => {
    log("warn", "report.failed", { error: errorText(failed) });
  });
}
