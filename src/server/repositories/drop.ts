import "server-only";

import { asc } from "drizzle-orm";

import { sku } from "@/domain/catalog";
import type { DropRelease } from "@/domain/drop";

import type { Db } from "../db/client";
import { drops } from "../db/schema";

export async function listDrops(db: Db): Promise<DropRelease[]> {
  const rows = await db.select().from(drops).orderBy(asc(drops.startsAt));
  return rows.map((row) => ({ ...row, sku: sku(row.sku) }));
}
