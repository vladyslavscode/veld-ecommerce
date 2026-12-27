import { z } from "zod";

/** An empty value means "not set", so a variable can be switched off without deleting it. */
const optional = (pattern: RegExp, expected: string) =>
  z.preprocess((value) => (value === "" ? undefined : value), z.string().regex(pattern, expected).optional());

const schema = z
  .object({
    /** A hosted Postgres (Neon or any other). Without it the store uses PGlite. */
    DATABASE_URL: optional(/^postgres(ql)?:\/\//, "Use a postgres:// connection string."),
    /** The public address, so the origin check does not rest on forwarded headers. */
    APP_ORIGIN: optional(/^https?:\/\/[^/]+\/?$/, "Use an origin like https://shop.example."),
    /** Opens `/api/cron/maintenance` to a caller that sends it. */
    CRON_SECRET: optional(/^.{16,}$/, "Use at least 16 characters."),
    /** Errors are also sent to Sentry when set. */
    SENTRY_DSN: optional(/^https:\/\/[^@/]+@[^/]+\/\d+$/, "Use a Sentry DSN."),
    /** Folder of the local PGlite database. */
    PGLITE_DIR: z.string().min(1).default(".data/pglite"),
    // Test mode only: a live key stops the process.
    STRIPE_SECRET_KEY: optional(/^(sk|rk)_test_/, "Use a Stripe test mode secret key."),
    STRIPE_PUBLISHABLE_KEY: optional(/^pk_test_/, "Use a Stripe test mode publishable key."),
    STRIPE_WEBHOOK_SECRET: optional(/^whsec_/, "Use a Stripe webhook signing secret."),
  })
  .refine(
    (env) => {
      const set = [env.STRIPE_SECRET_KEY, env.STRIPE_PUBLISHABLE_KEY, env.STRIPE_WEBHOOK_SECRET].filter(Boolean);
      return set.length === 0 || set.length === 3;
    },
    { message: "Set all three STRIPE_ variables, or none of them." },
  );

/** Parsed on first import, so a bad value stops the process at start. */
export const env = schema.parse(process.env);
