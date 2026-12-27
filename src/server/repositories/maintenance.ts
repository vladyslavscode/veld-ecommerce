import "server-only";

import { and, eq, inArray, lt, sql } from "drizzle-orm";

import { orderId, type OrderId } from "@/domain/order";

import type { Db } from "../db/client";
import {
  cartRequests,
  carts,
  inventory,
  orders,
  paymentEvents,
  preorderBatches,
  reservations,
} from "../db/schema";

export interface OpenOrder {
  readonly id: OrderId;
  readonly paymentId: string | null;
}

const open = { id: orders.id, paymentId: orders.paymentId };

const toOpen = (rows: readonly { id: string; paymentId: string | null }[]): OpenOrder[] =>
  rows.map((row) => ({ id: orderId(row.id), paymentId: row.paymentId }));

/** Unpaid orders older than `before`. */
export async function pendingOrdersBefore(db: Db, before: Date): Promise<OpenOrder[]> {
  return toOpen(
    await db
      .select(open)
      .from(orders)
      .where(and(eq(orders.status, "pending"), lt(orders.createdAt, before))),
  );
}

/** SKUs some reservation is still counted on. */
export async function skusHeld(db: Db): Promise<string[]> {
  const rows = await db.selectDistinct({ sku: reservations.sku }).from(reservations).where(eq(reservations.status, "active"));
  return rows.map((row) => row.sku);
}

/** Deletes orders with their lines; the secret link stops working. */
export async function deleteOrders(db: Db, ids: readonly OrderId[]): Promise<void> {
  if (ids.length === 0) return;
  await db.transaction(async (tx) => {
    await tx.delete(reservations).where(inArray(reservations.orderId, [...ids]));
    await tx.delete(orders).where(inArray(orders.id, [...ids]));
  });
}

export async function ordersBefore(db: Db, status: "failed" | "paid" | "refunded", before: Date): Promise<OpenOrder[]> {
  return toOpen(
    await db
      .select(open)
      .from(orders)
      .where(and(eq(orders.status, status), lt(orders.createdAt, before))),
  );
}

/** Puts a sold order's units back on the counters it took them from, then deletes it. */
export async function undoSale(db: Db, id: OrderId): Promise<void> {
  await db.transaction(async (tx) => {
    const sold = await tx
      .delete(reservations)
      .where(and(eq(reservations.orderId, id), eq(reservations.status, "committed")))
      .returning({ sku: reservations.sku, qty: reservations.qty, source: reservations.source });
    for (const { sku, qty, source } of sold) {
      if (source === "stock") {
        await tx.update(inventory).set({ onHand: sql`${inventory.onHand} + ${qty}` }).where(eq(inventory.sku, sku));
      } else {
        await tx
          .update(preorderBatches)
          .set({ sold: sql`${preorderBatches.sold} - ${qty}` })
          .where(eq(preorderBatches.sku, sku));
      }
    }
    await deleteOrders(tx, [id]);
  });
}

/** Carts untouched since `before`, except ones a checkout still holds units for. */
export async function deleteCartsBefore(db: Db, before: Date): Promise<number> {
  const gone = await db
    .delete(carts)
    .where(
      and(
        lt(carts.updatedAt, before),
        sql`not exists (select 1 from ${reservations} where ${reservations.cartId} = ${carts.id} and ${reservations.status} = 'active')`,
      ),
    )
    .returning({ id: carts.id });
  return gone.length;
}

/** Idempotency keys and handled events past the time anything is redelivered. */
export async function deleteKeysBefore(db: Db, requests: Date, events: Date): Promise<void> {
  await db.delete(cartRequests).where(lt(cartRequests.createdAt, requests));
  await db.delete(paymentEvents).where(lt(paymentEvents.createdAt, events));
}
