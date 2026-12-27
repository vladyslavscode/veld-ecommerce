import "server-only";

import { createHash } from "node:crypto";

import type { ErrorCode } from "@/contracts/api";
import type { CartView } from "@/contracts/cart";
import type { Started } from "@/contracts/checkout";
import { checkDropLimit } from "@/domain/availability";
import { unitsOf, type CartId } from "@/domain/cart";
import { priceIn, type Sku } from "@/domain/catalog";
import { checkBuild } from "@/domain/compatibility";
import { normalizeEmail, orderId, type Address, type Order, type OrderSnapshot } from "@/domain/order";
import { err, ok, type Result } from "@/domain/result";
import {
  REGION_CURRENCY,
  TAX_TABLE,
  type Destination,
  type EuCountry,
  type Region,
  type UsState,
} from "@/domain/tax";

import type { Db } from "../db/client";
import { errorText, log } from "../observability/log";
import { createCart, findCart, saveCart } from "../repositories/cart";
import { findParts } from "../repositories/catalog";
import { heldUntil, releaseCart, releaseOrder, reserve } from "../repositories/inventory";
import {
  createOrder,
  findOrderByCheckoutKey,
  findPendingOrders,
  lock,
  setOrderStatus,
  setPaymentId,
  unitsBought,
  unitsPending,
} from "../repositories/order";
import { priceCart, toView } from "./cart";
import type { PaymentProvider } from "./payments";

export interface CheckoutFailure {
  readonly code: ErrorCode;
  readonly message: string;
  readonly details?: { readonly cart?: CartView; readonly sku?: Sku; readonly token?: string };
}

const fail = (code: ErrorCode, message: string, details?: CheckoutFailure["details"]) =>
  err<CheckoutFailure>({ code, message, ...(details && { details }) });

/** Rolls the checkout transaction back with an answer for the customer. */
class Refusal extends Error {
  constructor(readonly failure: CheckoutFailure) {
    super(failure.message);
  }
}

/** Creates or re-reads the payment of an order that holds its units. */
async function pay(
  db: Db,
  provider: PaymentProvider,
  order: Order,
  expiresAt: Date,
): Promise<Result<Started, CheckoutFailure>> {
  try {
    const { paymentId, client } = await provider.create({ orderId: order.id, amount: order.snapshot.total });
    await setPaymentId(db, order.id, paymentId);
    return ok({ status: "pending", token: order.publicToken, expiresAt, payment: client });
  } catch (error) {
    log("error", "checkout.payment_failed", { orderId: order.id, error: errorText(error) });
    await releaseOrder(db, order.id);
    await setOrderStatus(db, order.id, "pending", "failed");
    return fail("PAYMENT_FAILED", "The payment could not be started.");
  }
}

/** A repeated request: answers for the order it made, without making another. */
async function resume(db: Db, provider: PaymentProvider, order: Order, now: Date) {
  if (order.status === "paid") return ok<Started>({ status: "paid", token: order.publicToken });
  if (order.status !== "pending") return fail("PAYMENT_FAILED", "That payment attempt is closed.");
  const expiresAt = await heldUntil(db, order.id, now);
  if (!expiresAt) return fail("RESERVATION_EXPIRED", "The hold on your items ran out.");
  return pay(db, provider, order, expiresAt);
}

export interface StartInput {
  readonly cartId: CartId | null;
  readonly region: Region;
  /** `Idempotency-Key` of the request. */
  readonly key: string;
  readonly version: number;
  readonly email: string;
  /** Already checked against the region. */
  readonly address: Address;
  readonly expectedTotal: number;
  readonly now: Date;
}

const isState = (value: string): value is UsState => Object.hasOwn(TAX_TABLE.us, value);
const isCountry = (value: string): value is EuCountry => Object.hasOwn(TAX_TABLE.eu, value);

/** A state or country with no rate counts as not yet known, so tax stays pending. */
export const destinationOf = (region: Region, { state, country }: { state?: string; country?: string }): Destination => {
  if (region === "US") return { region, ...(state && isState(state) && { state }) };
  if (region === "EU") return { region, ...(country && isCountry(country) && { country }) };
  return { region };
};

/**
 * Checks the cart again from the start, holds its units for 15 minutes and opens
 * a payment. Nothing the client sends decides a price: `expectedTotal` only
 * makes a changed total visible before anything is charged.
 */
export async function startCheckout(
  db: Db,
  provider: PaymentProvider,
  input: StartInput,
): Promise<Result<Started, CheckoutFailure>> {
  const { region, key, address, now } = input;
  const email = input.email.trim();
  const stored = input.cartId ? await findCart(db, input.cartId) : null;
  if (!stored || stored.lines.length === 0) return fail("VALIDATION", "Your cart is empty.");

  const repeated = await findOrderByCheckoutKey(db, stored.id, key);
  if (repeated) return resume(db, provider, repeated, now);

  const cart = { ...stored, region };
  const priced = await priceCart(db, cart, destinationOf(region, address), now);
  const view = toView(cart, priced, now);
  const { known, stock, totals } = priced;
  const refused = (code: ErrorCode, message: string, sku?: Sku) =>
    fail(code, message, { cart: view, ...(sku && { sku }) });

  if (cart.version !== input.version) return refused("VERSION_CONFLICT", "The cart changed since it was read.");
  if (!stock) return refused("INTERNAL", "Stock could not be checked.");
  if (known.length !== cart.lines.length) return refused("NOT_FOUND", "An item in the cart is no longer sold.");
  for (const line of known) {
    const id = line.sku;
    if (line.product.status !== "active") return refused("NOT_FOUND", "An item in the cart is no longer sold.", id);
    const drop = stock.get(id)?.drop;
    if (drop && (now < drop.startsAt || now >= drop.endsAt)) {
      return refused("OUT_OF_STOCK", "This drop is not open.", id);
    }
  }
  for (const buildId of new Set(known.flatMap((line) => line.buildId ?? []))) {
    const issue = checkBuild(known.filter((line) => line.buildId === buildId)).find((i) => i.severity === "block");
    if (issue) return refused("INCOMPATIBLE_BUILD", issue.reason);
  }
  if (totals.total.amount !== input.expectedTotal) return refused("PRICE_CHANGED", "The total changed.");

  const currency = REGION_CURRENCY[region];
  const snapshot: OrderSnapshot = {
    region,
    currency,
    lines: known.map((line, i) => ({
      ...totals.lines[i]!,
      unitPrice: priceIn(line.variant, currency),
      name: line.product.name,
      options: line.variant.options,
      ...(view.lines[i]?.shipWindow && { shipWindow: view.lines[i].shipWindow }),
    })),
    subtotal: totals.subtotal,
    buildDiscount: totals.buildDiscount,
    promoDiscount: totals.promoDiscount,
    shipping: totals.shipping,
    shippingTax: totals.shippingTax,
    tax: totals.tax,
    taxIncluded: totals.taxIncluded,
    total: totals.total,
    ...(totals.promo.status === "applied" && { promoCode: totals.promo.code }),
    address,
  };
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([normalizeEmail(email), cart.version, snapshot]))
    .digest("base64url");

  let held;
  try {
    held = await db.transaction(async (tx) => {
      // One checkout per cart at a time, and per email for the drop limit.
      await lock(tx, `cart:${cart.id}`);
      const again = await findOrderByCheckoutKey(tx, cart.id, key);
      if (again) return { repeated: again };
      await lock(tx, `email:${normalizeEmail(email)}`);

      const pending = await findPendingOrders(tx, cart.id);
      for (const { order, fingerprint: found } of pending) {
        if (found !== fingerprint) continue;
        // The same order still holds its units: a reload or a second tab.
        const expiresAt = await heldUntil(tx, order.id, now);
        if (expiresAt) return { order, expiresAt, superseded: [] };
      }
      for (const { order } of pending) await setOrderStatus(tx, order.id, "pending", "failed");
      await releaseCart(tx, cart.id);

      const drops = [...stock].flatMap(([id, { drop }]) => (drop ? [{ id, drop }] : []));
      const ids = drops.map(({ id }) => id);
      const bought = await unitsBought(tx, email, ids);
      const elsewhere = await unitsPending(tx, email, ids, cart.id, now);
      for (const { id, drop } of drops) {
        const allowed = checkDropLimit(drop, unitsOf(cart.lines, id), (bought.get(id) ?? 0) + (elsewhere.get(id) ?? 0));
        if (!allowed.ok) {
          throw new Refusal({ code: "LIMIT_EXCEEDED", message: allowed.error.message, details: { cart: view, sku: id } });
        }
      }

      const id = orderId(crypto.randomUUID());
      const reserved = await reserve(tx, { cartId: cart.id, orderId: id, items: cart.lines, now });
      if (!reserved.ok) {
        const sku = "sku" in reserved.error ? (reserved.error.sku as Sku) : undefined;
        throw new Refusal({
          code: reserved.error.code === "OUT_OF_STOCK" ? "OUT_OF_STOCK" : "VALIDATION",
          message: reserved.error.message,
          details: { cart: view, ...(sku && { sku }) },
        });
      }
      const order = await createOrder(tx, {
        id,
        cartId: cart.id,
        cartVersion: cart.version,
        checkoutKey: key,
        fingerprint,
        email,
        snapshot,
        now,
      });
      return { order, expiresAt: reserved.value.expiresAt, superseded: pending.map((p) => p.order) };
    });
  } catch (error) {
    if (error instanceof Refusal) return err(error.failure);
    throw error;
  }
  if ("repeated" in held) return resume(db, provider, held.repeated, now);

  // An older payment of this cart must not be completed beside the new one.
  for (const old of held.superseded) {
    if (!old.paymentId) continue;
    const cancelled = await provider.cancel(old.paymentId).catch((error: unknown) => {
      // It stays open at the provider; a late payment is still settled or refunded.
      log("error", "checkout.cancel_failed", { orderId: old.id, error: errorText(error) });
      return true;
    });
    if (!cancelled) {
      await releaseOrder(db, held.order.id);
      await setOrderStatus(db, held.order.id, "pending", "failed");
      return fail("PAYMENT_FAILED", "Your earlier payment has already gone through.", { token: old.publicToken });
    }
  }
  return pay(db, provider, held.order, held.expiresAt);
}

/**
 * A cart of its own for "Buy now", so the main one is left alone. `null` when
 * the item is not sold. Stock is checked at checkout.
 */
export async function createBuyNowCart(db: Db, id: Sku, region: Region, now: Date): Promise<CartId | null> {
  const part = (await findParts(db, [id])).get(id);
  if (!part || part.product.status !== "active") return null;
  const cart = await createCart(db, { region, now });
  const line = { sku: id, qty: 1, addedUnitPrice: priceIn(part.variant, REGION_CURRENCY[region]) };
  const saved = await saveCart(db, { ...cart, lines: [line] }, now);
  return saved.ok ? cart.id : null;
}
