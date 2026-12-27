import "server-only";

import { env } from "@/config/env";
import type { Payment } from "@/contracts/checkout";
import type { CartLine } from "@/domain/cart";
import type { Money } from "@/domain/money";
import { normalizeEmail, type Order, type OrderId, type RefundReason } from "@/domain/order";

import type { Db } from "../db/client";
import { log } from "../observability/log";
import { findCart, saveCart } from "../repositories/cart";
import { commitOrder, getStock, releaseOrder, reserve } from "../repositories/inventory";
import {
  findOrder,
  findOrderByPayment,
  lock,
  markRefunded,
  paidTwin,
  recordEvent,
  setOrderStatus,
  setPaymentId,
  unitsBought,
  wasHandled,
} from "../repositories/order";
import { stripeProvider } from "./stripe";

export interface PaymentProvider {
  /** Asking again for the same order gives the same payment. */
  create(order: {
    readonly orderId: OrderId;
    readonly amount: Money;
  }): Promise<{ readonly paymentId: string; readonly client: Payment }>;
  /** False when it is too late: the customer has paid or is paying. */
  cancel(paymentId: string): Promise<boolean>;
  /** Safe to repeat. */
  refund(paymentId: string, orderId: OrderId): Promise<void>;
  /** The event a finished payment should have sent, or `null` while it is open. */
  lookup?(paymentId: string): Promise<PaymentEvent | null>;
}

export interface PaymentEvent {
  readonly id: string;
  readonly type: "succeeded" | "failed" | "canceled";
  readonly paymentId: string;
  readonly orderId?: OrderId;
  readonly amount: number;
  readonly currency: string;
}

/** Takes no money and asks for no card; the customer picks the outcome. */
export const demoProvider: PaymentProvider = {
  create: async ({ orderId }) => ({ paymentId: `demo_${orderId}`, client: { provider: "demo" } }),
  cancel: async () => true,
  refund: async () => {},
};

export const isDemo = (): boolean => env.STRIPE_SECRET_KEY === undefined;

export function paymentProvider(): PaymentProvider {
  const { STRIPE_SECRET_KEY: secretKey, STRIPE_PUBLISHABLE_KEY: publishableKey } = env;
  return secretKey && publishableKey ? stripeProvider({ secretKey, publishableKey }) : demoProvider;
}

/** Removes what was paid for; anything added since stays. */
async function takeFromCart(db: Db, order: Order, now: Date): Promise<void> {
  // One retry: the customer may be changing the cart right now.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const cart = await findCart(db, order.cartId);
    if (!cart) return;
    const paid = new Map<string, number>();
    for (const line of order.snapshot.lines) paid.set(line.sku, (paid.get(line.sku) ?? 0) + line.qty);

    const lines = cart.lines.flatMap((line): CartLine[] => {
      const taken = Math.min(line.qty, paid.get(line.sku) ?? 0);
      paid.set(line.sku, (paid.get(line.sku) ?? 0) - taken);
      return taken === line.qty ? [] : [{ ...line, qty: line.qty - taken }];
    });
    const { promoCode, ...rest } = cart;
    const saved = await saveCart(db, { ...rest, lines, ...(lines.length > 0 && promoCode && { promoCode }) }, now);
    if (saved.ok) return;
  }
  log("warn", "payment.cart_not_emptied", { orderId: order.id });
}

async function overDropLimit(db: Db, order: Order, now: Date): Promise<boolean> {
  const skus = order.snapshot.lines.map((line) => line.sku);
  const stock = await getStock(db, skus, now);
  const bought = await unitsBought(db, order.email, skus);
  return skus.some((id) => {
    const limit = stock.get(id)?.drop?.perCustomerLimit;
    const wanted = order.snapshot.lines.reduce((total, line) => (line.sku === id ? total + line.qty : total), 0);
    return limit !== undefined && (bought.get(id) ?? 0) + wanted > limit;
  });
}

/** Applies a successful payment. A reason means the money has to go back. */
async function fulfil(db: Db, order: Order, event: PaymentEvent, now: Date): Promise<RefundReason | null> {
  const { total } = order.snapshot;
  if (event.amount !== total.amount || event.currency !== total.currency) return "amount";
  if (await paidTwin(db, order)) return "duplicate";
  if (await overDropLimit(db, order, now)) return "limit";

  // Held afresh in the same transaction, so it does not matter whether the hold
  // from checkout is still there, has expired or was replaced.
  await releaseOrder(db, order.id);
  const items = order.snapshot.lines.map(({ sku, qty }) => ({ sku, qty }));
  const held = await reserve(db, { cartId: order.cartId, orderId: order.id, items, now });
  if (!held.ok) return "sold_out";

  await commitOrder(db, order.id);
  await setOrderStatus(db, order.id, order.status, "paid");
  await takeFromCart(db, order, now);
  return null;
}

/** Changes the order for one event. True when the event's payment must be refunded. */
async function settle(db: Db, order: Order, event: PaymentEvent, now: Date): Promise<boolean> {
  if (event.type === "failed") return false;
  if (event.type === "canceled") {
    if (order.status === "pending") {
      await releaseOrder(db, order.id);
      await setOrderStatus(db, order.id, "pending", "failed");
    }
    return false;
  }

  const another = order.paymentId !== undefined && order.paymentId !== event.paymentId;
  // A second charge for an order that is settled goes straight back.
  if (order.status === "paid") return another;
  // An earlier attempt recorded the decision but the refund did not go through.
  if (order.status === "refunded") return true;

  if (order.paymentId === undefined) await setPaymentId(db, order.id, event.paymentId);
  const reason = await fulfil(db, order, event, now);
  if (reason === null) return false;
  await releaseOrder(db, order.id);
  await markRefunded(db, order.id, reason);
  log("warn", "payment.refunding", { orderId: order.id, reason });
  return true;
}

/**
 * The only way an order becomes paid. Call it with verified events. Delivering
 * one again changes nothing; a failure leaves it to be delivered again.
 */
export async function handlePaymentEvent(
  db: Db,
  provider: PaymentProvider,
  event: PaymentEvent,
  now: Date,
): Promise<"handled" | "duplicate" | "unknown"> {
  if (await wasHandled(db, event.id)) return "duplicate";
  const found =
    (await findOrderByPayment(db, event.paymentId)) ?? (event.orderId ? await findOrder(db, event.orderId) : null);
  if (!found) {
    log("warn", "payment.unknown_order", { eventId: event.id });
    return "unknown";
  }

  const refund = await db.transaction(async (tx) => {
    await lock(tx, `cart:${found.cartId}`);
    await lock(tx, `email:${normalizeEmail(found.email)}`);
    const order = await findOrder(tx, found.id);
    return order ? settle(tx, order, event, now) : false;
  });
  // Outside the transaction: a network call must not hold the database.
  if (refund) await provider.refund(event.paymentId, found.id);

  await recordEvent(db, event.id, now);
  log("info", "payment.event", { eventId: event.id, type: event.type, orderId: found.id });
  return "handled";
}
