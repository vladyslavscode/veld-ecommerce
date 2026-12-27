// Creates the local database, applies migrations and seeds it when empty.
// `--reset` deletes it first, which also moves the drop dates to today.
import { rm } from "node:fs/promises";

import { env } from "@/config/env";
import { openDatabase } from "@/server/db/client";
import { isSeeded, seed } from "@/server/db/seed";

if (process.argv.includes("--reset")) await rm(env.PGLITE_DIR, { recursive: true, force: true });

const { db, close } = await openDatabase(env.PGLITE_DIR);
try {
  const seeded = await isSeeded(db);
  if (!seeded) await seed(db, new Date());
  console.log(`Database ${env.PGLITE_DIR}: ${seeded ? "up to date" : "created and seeded"}.`);
} finally {
  await close();
}
