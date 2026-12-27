import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";

import { cartId, type Cart, type CartId, type CartLine } from "@/domain/cart";
import { sku } from "@/domain/catalog";
import { money } from "@/domain/money";
import { err, ok, type DomainError, type Result } from "@/domain/result";
import type { Region } from "@/domain/tax";

import type { Db } from "../db/client";
import { cartLines, cartRequests, carts } from "../db/schema";

type CartRow = typeof carts.$inferSelect;

function toLine(row: typeof cartLines.$inferSelect): CartLine {
  return {
    sku: sku(row.sku),
    qty: row.qty,
    ...(row.buildId === null ? {} : { buildId: row.buildId }),
    addedUnitPrice: money(row.addedUnitAmount, row.addedCurrency),
  };
}

function toCart(row: CartRow, lines: readonly CartLine[]): Cart {
  return {
    id: cartId(row.id),
    version: row.version,
    region: row.region,
    ...(row.promoCode === null ? {} : { promoCode: row.promoCode }),
    lines,
  };
}

export async function createCart(db: Db, { region, now }: { region: Region; now: Date }): Promise<Cart> {
  const row = { id: crypto.randomUUID(), version: 1, region, promoCode: null, createdAt: now, updatedAt: now };
  await db.insert(carts).values(row);
  return toCart(row, []);
}

export async function findCart(db: Db, id: CartId): Promise<Cart | null> {
  const [row] = await db.select().from(carts).where(eq(carts.id, id));
  if (!row) return null;
  const lines = await db.select().from(cartLines).where(eq(cartLines.cartId, id)).orderBy(asc(cartLines.id));
  return toCart(row, lines.map(toLine));
}

/**
 * Replaces the cart's content if nobody saved it since `cart.version` was read.
 * Returns the cart with its new version.
 */
export async function saveCart(
  db: Db,
  cart: Cart,
  now: Date,
  requestKey?: string,
): Promise<Result<Cart, DomainError>> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(carts)
      .set({
        region: cart.region,
        promoCode: cart.promoCode ?? null,
        version: sql`${carts.version} + 1`,
        updatedAt: now,
      })
      .where(and(eq(carts.id, cart.id), eq(carts.version, cart.version)))
      .returning();

    if (!row) {
      const [existing] = await tx.select({ id: carts.id }).from(carts).where(eq(carts.id, cart.id));
      return err<DomainError>(
        existing
          ? { code: "VERSION_CONFLICT", message: "The cart changed since it was read." }
          : { code: "NOT_FOUND", message: "The cart does not exist." },
      );
    }

    if (requestKey !== undefined) {
      await tx.insert(cartRequests).values({ cartId: cart.id, key: requestKey, createdAt: now });
    }

    await tx.delete(cartLines).where(eq(cartLines.cartId, cart.id));
    if (cart.lines.length > 0) {
      await tx.insert(cartLines).values(
        cart.lines.map((line) => ({
          cartId: cart.id,
          sku: line.sku,
          qty: line.qty,
          buildId: line.buildId ?? null,
          addedUnitAmount: line.addedUnitPrice.amount,
          addedCurrency: line.addedUnitPrice.currency,
        })),
      );
    }
    return ok(toCart(row, cart.lines));
  });
}

export async function wasApplied(db: Db, id: CartId, requestKey: string): Promise<boolean> {
  const found = await db
    .select({ key: cartRequests.key })
    .from(cartRequests)
    .where(and(eq(cartRequests.cartId, id), eq(cartRequests.key, requestKey)));
  return found.length > 0;
}

export async function countCartUnits(db: Db, id: CartId): Promise<number> {
  const [row] = await db
    .select({ units: sql<number>`coalesce(sum(${cartLines.qty}), 0)`.mapWith(Number) })
    .from(cartLines)
    .where(eq(cartLines.cartId, id));
  return row?.units ?? 0;
}
