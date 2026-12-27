import "server-only";

import { randomBytes } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";

import { cartId, type CartId } from "@/domain/cart";
import { sku, type Sku } from "@/domain/catalog";
import { normalizeEmail, orderId, type Order, type OrderId, type OrderSnapshot, type OrderStatus } from "@/domain/order";

import type { Db } from "../db/client";
import { orderSnapshot } from "../db/codecs";
import { orderLines, orders } from "../db/schema";

export interface NewOrder {
  readonly cartId: CartId;
  readonly email: string;
  readonly snapshot: OrderSnapshot;
  readonly now: Date;
}

function toOrder(row: typeof orders.$inferSelect): Order {
  return {
    id: orderId(row.id),
    publicToken: row.publicToken,
    cartId: cartId(row.cartId),
    status: row.status,
    email: row.email,
    snapshot: orderSnapshot.parse(row.snapshot),
    createdAt: row.createdAt,
  };
}

/** Stores a new unpaid order. */
export async function createOrder(db: Db, { cartId: cart, email, snapshot, now }: NewOrder): Promise<Order> {
  const row = {
    id: crypto.randomUUID(),
    publicToken: randomBytes(24).toString("base64url"),
    cartId: cart,
    status: "pending" as const,
    email,
    emailNormalized: normalizeEmail(email),
    snapshot,
    createdAt: now,
  };
  await db.transaction(async (tx) => {
    await tx.insert(orders).values(row);
    await tx
      .insert(orderLines)
      .values(snapshot.lines.map((line, lineNo) => ({ orderId: row.id, lineNo, sku: line.sku, qty: line.qty })));
  });
  return toOrder(row);
}

export async function findOrderByToken(db: Db, token: string): Promise<Order | null> {
  const [row] = await db.select().from(orders).where(eq(orders.publicToken, token));
  return row ? toOrder(row) : null;
}

/** Moves an order on, only from the expected status. False when it was elsewhere. */
export async function setOrderStatus(db: Db, id: OrderId, from: OrderStatus, to: OrderStatus): Promise<boolean> {
  const changed = await db
    .update(orders)
    .set({ status: to })
    .where(and(eq(orders.id, id), eq(orders.status, from)))
    .returning({ id: orders.id });
  return changed.length > 0;
}

/** Units of these SKUs already paid for under this email, for drop limits. */
export async function unitsBought(db: Db, email: string, skus: readonly Sku[]): Promise<Map<Sku, number>> {
  if (skus.length === 0) return new Map();
  const rows = await db
    .select({ sku: orderLines.sku, qty: sql<number>`sum(${orderLines.qty})`.mapWith(Number) })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(
      and(
        eq(orders.emailNormalized, normalizeEmail(email)),
        eq(orders.status, "paid"),
        inArray(orderLines.sku, [...skus]),
      ),
    )
    .groupBy(orderLines.sku);

  return new Map(rows.map((row) => [sku(row.sku), row.qty]));
}
