import { afterAll, beforeAll } from "vitest";

import { openDatabase, type Database, type Db } from "@/server/db/client";
import { seed } from "@/server/db/seed";

export const NOW = new Date("2026-06-15T12:00:00Z");

export const minutes = (count: number): Date => new Date(NOW.getTime() + count * 60_000);

/** A seeded in-memory database shared by the tests of one `describe`. */
export function seededDatabase(): () => Db {
  let database: Database;
  beforeAll(async () => {
    database = await openDatabase();
    await seed(database.db, NOW);
  });
  afterAll(() => database.close());
  return () => database.db;
}
