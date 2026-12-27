import "server-only";

import { and, eq, gt, inArray, lte, sql, type SQL } from "drizzle-orm";

import { RESERVATION_TTL_MS, type Drop, type Inventory, type PreorderBatch } from "@/domain/availability";
import type { CartId } from "@/domain/cart";
import { sku, type Sku } from "@/domain/catalog";
import type { OrderId } from "@/domain/order";
import { err, ok, type DomainError, type Result } from "@/domain/result";

import type { Db } from "../db/client";
import { drops, inventory, preorderBatches, reservations } from "../db/schema";

export interface Stock {
  readonly inventory: Inventory;
  readonly drop?: Drop;
  readonly preorder?: PreorderBatch;
}

export interface Held {
  readonly sku: Sku;
  readonly qty: number;
  readonly source: "stock" | "preorder";
}

export interface ReserveInput {
  readonly cartId: CartId;
  readonly items: readonly { readonly sku: Sku; readonly qty: number }[];
  readonly now: Date;
  readonly orderId?: OrderId;
}

export interface Reservation {
  readonly expiresAt: Date;
  readonly items: readonly Held[];
}

const heldColumns = { sku: reservations.sku, qty: reservations.qty, source: reservations.source };
type HeldRow = { sku: string; qty: number; source: Held["source"] };

const toHeld = (rows: readonly HeldRow[]): Held[] => rows.map((row) => ({ ...row, sku: sku(row.sku) }));

// Counter rows are always touched in SKU order, so two transactions cannot deadlock.
const bySku = <T extends { readonly sku: string }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => a.sku.localeCompare(b.sku));

/** Ends the matching active reservations and gives their units back. */
async function release(tx: Db, where: SQL | undefined): Promise<number> {
  const released = await tx
    .update(reservations)
    .set({ status: "released" })
    .where(and(eq(reservations.status, "active"), where))
    .returning(heldColumns);

  for (const { sku: id, qty, source } of bySku(released)) {
    if (source === "stock") {
      await tx
        .update(inventory)
        .set({ reserved: sql`${inventory.reserved} - ${qty}` })
        .where(eq(inventory.sku, id));
    } else {
      await tx
        .update(preorderBatches)
        .set({ reserved: sql`${preorderBatches.reserved} - ${qty}` })
        .where(eq(preorderBatches.sku, id));
    }
  }
  return released.length;
}

const expired = (skus: readonly Sku[], now: Date) =>
  and(inArray(reservations.sku, [...skus]), lte(reservations.expiresAt, now));

/** Stock per SKU, after freeing expired reservations. Unknown SKUs are absent. */
export async function getStock(db: Db, skus: readonly Sku[], now: Date): Promise<Map<Sku, Stock>> {
  if (skus.length === 0) return new Map();
  // Looked at first: at a drop most reads find nothing to free and need no transaction.
  const [stale] = await db
    .select({ id: reservations.id })
    .from(reservations)
    .where(and(eq(reservations.status, "active"), expired(skus, now)))
    .limit(1);
  if (stale) await db.transaction((tx) => release(tx, expired(skus, now)));

  const rows = await db
    .select()
    .from(inventory)
    .leftJoin(drops, eq(drops.sku, inventory.sku))
    .leftJoin(preorderBatches, eq(preorderBatches.sku, inventory.sku))
    .where(inArray(inventory.sku, [...skus]));

  return new Map(
    rows.map(({ inventory: stock, drops: drop, preorder_batches: batch }) => [
      sku(stock.sku),
      {
        inventory: { onHand: stock.onHand, reserved: stock.reserved },
        ...(drop && {
          drop: {
            startsAt: drop.startsAt,
            endsAt: drop.endsAt,
            allocation: drop.allocation,
            perCustomerLimit: drop.perCustomerLimit,
          },
        }),
        ...(batch && {
          preorder: {
            allocation: batch.allocation,
            sold: batch.sold,
            reserved: batch.reserved,
            shipWindow: { from: batch.shipFrom, to: batch.shipTo },
          },
        }),
      },
    ]),
  );
}

class Shortage extends Error {
  constructor(readonly sku: Sku) {
    super(`Not enough units of ${sku}`);
  }
}

/** Holds units on hand, or on the preorder batch once nothing is left on hand. */
async function hold(tx: Db, id: Sku, qty: number): Promise<Held["source"]> {
  const fromStock = await tx
    .update(inventory)
    .set({ reserved: sql`${inventory.reserved} + ${qty}` })
    .where(and(eq(inventory.sku, id), sql`${inventory.onHand} - ${inventory.reserved} >= ${qty}`))
    .returning({ sku: inventory.sku });
  if (fromStock.length > 0) return "stock";

  const fromBatch = await tx
    .update(preorderBatches)
    .set({ reserved: sql`${preorderBatches.reserved} + ${qty}` })
    .where(
      and(
        eq(preorderBatches.sku, id),
        sql`${preorderBatches.allocation} - ${preorderBatches.sold} - ${preorderBatches.reserved} >= ${qty}`,
        sql`exists (select 1 from ${inventory} where ${inventory.sku} = ${id} and ${inventory.onHand} = 0)`,
      ),
    )
    .returning({ sku: preorderBatches.sku });
  if (fromBatch.length > 0) return "preorder";

  throw new Shortage(id);
}

/**
 * Holds every item for `RESERVATION_TTL_MS`, or nothing at all. Replaces the
 * cart's earlier reservation, unless it is made for an order that was already
 * paid: that one must not take units from a checkout in progress. Whether a drop has opened and the customer is
 * within its limit is for the caller to check.
 */
export async function reserve(
  db: Db,
  { cartId, items, now, orderId }: ReserveInput,
): Promise<Result<Reservation, DomainError>> {
  if (items.length === 0 || items.some(({ qty }) => !Number.isSafeInteger(qty) || qty < 1)) {
    return err({ code: "VALIDATION", message: "Reserve at least one item with a positive whole quantity." });
  }

  const totals = new Map<Sku, number>();
  for (const item of items) totals.set(item.sku, (totals.get(item.sku) ?? 0) + item.qty);
  const wanted = bySku([...totals].map(([id, qty]) => ({ sku: id, qty })));
  const expiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);

  try {
    const held = await db.transaction(async (tx) => {
      await release(tx, expired([...totals.keys()], now));
      if (orderId === undefined) await release(tx, eq(reservations.cartId, cartId));

      const result: Held[] = [];
      for (const { sku: id, qty } of wanted) result.push({ sku: id, qty, source: await hold(tx, id, qty) });
      await tx
        .insert(reservations)
        .values(result.map((item) => ({ ...item, cartId, orderId, status: "active" as const, expiresAt })));
      return result;
    });
    return ok({ expiresAt, items: held });
  } catch (error) {
    if (!(error instanceof Shortage)) throw error;
    return err({ code: "OUT_OF_STOCK", message: error.message, sku: error.sku });
  }
}

export async function releaseCart(db: Db, cartId: CartId): Promise<void> {
  await db.transaction((tx) => release(tx, eq(reservations.cartId, cartId)));
}

export async function releaseOrder(db: Db, orderId: OrderId): Promise<void> {
  await db.transaction((tx) => release(tx, eq(reservations.orderId, orderId)));
}

/** When the order's hold on its units runs out, or `null` if it holds none now. */
export async function heldUntil(db: Db, orderId: OrderId, now: Date): Promise<Date | null> {
  const [row] = await db
    .select({ expiresAt: reservations.expiresAt })
    .from(reservations)
    .where(and(eq(reservations.orderId, orderId), eq(reservations.status, "active"), gt(reservations.expiresAt, now)))
    .limit(1);
  return row?.expiresAt ?? null;
}

/** Units this cart's own checkout is holding, which are still for sale to it. */
export async function heldByCart(db: Db, cartId: CartId, now: Date): Promise<Held[]> {
  const rows = await db
    .select(heldColumns)
    .from(reservations)
    .where(and(eq(reservations.cartId, cartId), eq(reservations.status, "active"), gt(reservations.expiresAt, now)));
  return toHeld(rows);
}

/** Turns the order's active reservations into sales after payment. */
export async function commitOrder(db: Db, orderId: OrderId): Promise<Held[]> {
  return db.transaction(async (tx) => {
    const committed = await tx
      .update(reservations)
      .set({ status: "committed" })
      .where(and(eq(reservations.orderId, orderId), eq(reservations.status, "active")))
      .returning(heldColumns);

    for (const { sku: id, qty, source } of bySku(committed)) {
      if (source === "stock") {
        await tx
          .update(inventory)
          .set({ onHand: sql`${inventory.onHand} - ${qty}`, reserved: sql`${inventory.reserved} - ${qty}` })
          .where(eq(inventory.sku, id));
      } else {
        await tx
          .update(preorderBatches)
          .set({
            reserved: sql`${preorderBatches.reserved} - ${qty}`,
            sold: sql`${preorderBatches.sold} + ${qty}`,
          })
          .where(eq(preorderBatches.sku, id));
      }
    }
    return toHeld(committed);
  });
}

/** Which of the SKUs are drops. Read apart from stock, so promotions survive a stock failure. */
export async function findDropSkus(db: Db, skus: readonly Sku[]): Promise<Set<Sku>> {
  if (skus.length === 0) return new Set();
  const rows = await db.select({ sku: drops.sku }).from(drops).where(inArray(drops.sku, [...skus]));
  return new Set(rows.map((row) => sku(row.sku)));
}
