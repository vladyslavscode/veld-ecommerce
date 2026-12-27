import "server-only";

import { sql } from "drizzle-orm";

import type { Db } from "../db/client";

export async function pingDatabase(db: Db): Promise<void> {
  await db.execute(sql`select 1`);
}
