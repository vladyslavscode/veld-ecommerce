// Creates the local database, applies migrations and seeds it when empty.
// `--reset` deletes it first, which also moves the drop dates to today.
import { rm } from "node:fs/promises";

import { env } from "@/config/env";
import { openDatabase, openPostgres } from "@/server/db/client";
import { isSeeded, seed } from "@/server/db/seed";

const reset = process.argv.includes("--reset");
if (reset && env.DATABASE_URL) throw new Error("--reset only rebuilds the local database. Unset DATABASE_URL.");
if (reset) await rm(env.PGLITE_DIR, { recursive: true, force: true });

const { db, close } = env.DATABASE_URL
  ? await openPostgres(env.DATABASE_URL, { applyMigrations: true })
  : await openDatabase(env.PGLITE_DIR);
try {
  const seeded = await isSeeded(db);
  if (!seeded) await seed(db, new Date());
  // The connection string holds a password, so it is not printed.
  console.log(`Database ${env.DATABASE_URL ? "DATABASE_URL" : env.PGLITE_DIR}: ${seeded ? "up to date" : "created and seeded"}.`);
} finally {
  await close();
}
