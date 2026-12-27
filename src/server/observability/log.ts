import "server-only";

/**
 * What went wrong, without the values involved: a failed query's own message
 * lists its parameters, an email among them, while its cause does not.
 */
export function errorText(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  if (error.cause instanceof Error) return `${error.name}: ${error.cause.message}`;
  return error.message.startsWith("Failed query") ? error.name : `${error.name}: ${error.message}`;
}

/** One JSON object per line. Never pass emails, addresses or tokens. */
export function log(level: "info" | "warn" | "error", event: string, fields: Record<string, unknown> = {}): void {
  console[level](JSON.stringify({ time: new Date().toISOString(), level, event, ...fields }));
}
