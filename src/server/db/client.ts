import "server-only";

import { mkdir } from "node:fs/promises";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { env } from "@/config/env";

import { errorText, log } from "../observability/log";

/** Driver-independent, so a hosted Postgres driver can replace PGlite. */
export type Db = PgDatabase<PgQueryResultHKT>;

export interface Database {
  readonly db: Db;
  close(): Promise<void>;
}

const migrationsFolder = path.join(process.cwd(), "src/server/db/migrations");

/**
 * A hosted Postgres. Migrations are applied by `npm run db:setup`, not by the
 * server: many instances start at once.
 */
export async function openPostgres(url: string, { applyMigrations = false } = {}): Promise<Database> {
  const [{ Pool }, { drizzle: connect }, { migrate: apply }] = await Promise.all([
    import("pg"),
    import("drizzle-orm/node-postgres"),
    import("drizzle-orm/node-postgres/migrator"),
  ]);
  const pool = new Pool({ connectionString: url, max: 10 });
  // An idle connection the server drops must not end the process.
  pool.on("error", (error) => log("warn", "db.idle_connection_lost", { error: errorText(error) }));
  const db = connect(pool);
  if (applyMigrations) await apply(db, { migrationsFolder });
  return { db, close: () => pool.end() };
}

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
  shared.veldDatabase ??= (env.DATABASE_URL ? openPostgres(env.DATABASE_URL) : openDatabase(env.PGLITE_DIR)).catch((error: unknown) => {
    shared.veldDatabase = undefined;
    throw error;
  });
  return (await shared.veldDatabase).db;
}
