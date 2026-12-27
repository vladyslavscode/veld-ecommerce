import "server-only";

import { eq } from "drizzle-orm";

import { normalizeCode, type Promotion } from "@/domain/promotions";

import type { Db } from "../db/client";
import { promotionShape } from "../db/codecs";
import { promotions } from "../db/schema";

export async function findPromotion(db: Db, code: string): Promise<Promotion | null> {
  const [row] = await db.select().from(promotions).where(eq(promotions.code, normalizeCode(code)));
  if (!row) return null;
  // Optional fields are NULL in the table and absent in the domain.
  return promotionShape.parse(Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)));
}
