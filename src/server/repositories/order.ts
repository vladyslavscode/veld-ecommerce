import "server-only";

import { randomBytes } from "node:crypto";

import { and, eq, gt, inArray, ne, sql } from "drizzle-orm";

import { cartId, type CartId } from "@/domain/cart";
import { sku, type Sku } from "@/domain/catalog";
import { normalizeEmail, orderId, type Order, type OrderId, type OrderSnapshot, type OrderStatus, type RefundReason } from "@/domain/order";

import type { Db } from "../db/client";
import { orderSnapshot } from "../db/codecs";
import { orderLines, orders, paymentEvents, reservations } from "../db/schema";

export interface NewOrder {
  readonly cartId: CartId;
  readonly email: string;
  readonly snapshot: OrderSnapshot;
  readonly now: Date;
  /** Chosen by the caller when units are reserved for the order before it is written. */
  readonly id?: OrderId;
  readonly cartVersion?: number;
  readonly checkoutKey?: string;
  readonly fingerprint?: string;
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
    cartVersion: row.cartVersion,
    ...(row.paymentId !== null && { paymentId: row.paymentId }),
    ...(row.refundReason !== null && { refundReason: row.refundReason }),
  };
}

/** Stores a new unpaid order. */
export async function createOrder(db: Db, input: NewOrder): Promise<Order> {
  const { cartId: cart, email, snapshot, now } = input;
  const row = {
    id: input.id ?? orderId(crypto.randomUUID()),
    publicToken: randomBytes(24).toString("base64url"),
    cartId: cart,
    status: "pending" as const,
    email,
    emailNormalized: normalizeEmail(email),
    snapshot,
    createdAt: now,
    cartVersion: input.cartVersion ?? 0,
    checkoutKey: input.checkoutKey ?? null,
    fingerprint: input.fingerprint ?? null,
    paymentId: null,
    refundReason: null,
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

/** Makes transactions that name the same thing run one after another. */
export async function lock(tx: Db, name: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${name}))`);
}

export async function findOrder(db: Db, id: OrderId): Promise<Order | null> {
  const [row] = await db.select().from(orders).where(eq(orders.id, id));
  return row ? toOrder(row) : null;
}

export async function findOrderByPayment(db: Db, paymentId: string): Promise<Order | null> {
  const [row] = await db.select().from(orders).where(eq(orders.paymentId, paymentId));
  return row ? toOrder(row) : null;
}

export async function findOrderByCheckoutKey(db: Db, cart: CartId, checkoutKey: string): Promise<Order | null> {
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.cartId, cart), eq(orders.checkoutKey, checkoutKey)));
  return row ? toOrder(row) : null;
}

/** Unpaid orders of this cart, with the hash of what each one holds. */
export async function findPendingOrders(db: Db, cart: CartId): Promise<{ order: Order; fingerprint: string | null }[]> {
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.cartId, cart), eq(orders.status, "pending")));
  return rows.map((row) => ({ order: toOrder(row), fingerprint: row.fingerprint }));
}

export async function setPaymentId(db: Db, id: OrderId, paymentId: string): Promise<void> {
  await db.update(orders).set({ paymentId }).where(eq(orders.id, id));
}

/** Whether this very cart content has been paid for by another order. */
export async function paidTwin(db: Db, order: Order): Promise<boolean> {
  const found = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.cartId, order.cartId),
        eq(orders.cartVersion, order.cartVersion),
        eq(orders.status, "paid"),
        ne(orders.id, order.id),
      ),
    )
    .limit(1);
  return found.length > 0;
}

export async function markRefunded(db: Db, id: OrderId, reason: RefundReason): Promise<void> {
  await db.update(orders).set({ status: "refunded", refundReason: reason }).where(eq(orders.id, id));
}

/** Units other carts of this email are holding in a payment that is still open. */
export async function unitsPending(
  db: Db,
  email: string,
  skus: readonly Sku[],
  except: CartId,
  now: Date,
): Promise<Map<Sku, number>> {
  if (skus.length === 0) return new Map();
  const rows = await db
    .select({ sku: reservations.sku, qty: sql<number>`sum(${reservations.qty})`.mapWith(Number) })
    .from(reservations)
    .innerJoin(orders, eq(orders.id, reservations.orderId))
    .where(
      and(
        eq(orders.emailNormalized, normalizeEmail(email)),
        ne(orders.cartId, except),
        eq(reservations.status, "active"),
        gt(reservations.expiresAt, now),
        inArray(reservations.sku, [...skus]),
      ),
    )
    .groupBy(reservations.sku);
  return new Map(rows.map((row) => [sku(row.sku), row.qty]));
}

export async function wasHandled(db: Db, eventId: string): Promise<boolean> {
  const found = await db.select({ id: paymentEvents.id }).from(paymentEvents).where(eq(paymentEvents.id, eventId));
  return found.length > 0;
}

export async function recordEvent(db: Db, eventId: string, now: Date): Promise<void> {
  await db.insert(paymentEvents).values({ id: eventId, createdAt: now }).onConflictDoNothing();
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
