import "server-only";

import { mkdir } from "node:fs/promises";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { env } from "@/config/env";

/** Driver-independent, so a hosted Postgres driver can replace PGlite. */
export type Db = PgDatabase<PgQueryResultHKT>;

export interface Database {
  readonly db: Db;
  close(): Promise<void>;
}

const migrationsFolder = path.join(process.cwd(), "src/server/db/migrations");

/** Opens a PGlite database and applies pending migrations. In memory without `dataDir`. */
export async function openDatabase(dataDir?: string): Promise<Database> {
  if (dataDir) await mkdir(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  const db = drizzle(client);
  await migrate(db, { migrationsFolder });
  return { db, close: () => client.close() };
}

// PGlite allows one connection per folder; dev reloads must reuse it.
const shared = globalThis as { veldDatabase?: Promise<Database> | undefined };

export async function getDb(): Promise<Db> {
  shared.veldDatabase ??= openDatabase(env.PGLITE_DIR).catch((error: unknown) => {
    shared.veldDatabase = undefined;
    throw error;
  });
  return (await shared.veldDatabase).db;
}
