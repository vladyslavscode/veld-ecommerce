import "server-only";

import type { ErrorCode } from "@/contracts/api";
import type { CartAction, CartView } from "@/contracts/cart";
import { availability, sellableUnits } from "@/domain/availability";
import { buildShapeError } from "@/domain/build";
import {
  addLine,
  countUnits,
  findLine,
  MAX_LINE_QTY,
  removeLine,
  setLineQty,
  unitsOf,
  type Cart,
  type CartId,
  type CartLine,
} from "@/domain/cart";
import { priceIn, renderPath, sku, variantLabel, type Sku } from "@/domain/catalog";
import { checkBuild } from "@/domain/compatibility";
import { quote } from "@/domain/pricing";
import { normalizeCode } from "@/domain/promotions";
import { err, ok, type Result } from "@/domain/result";
import { REGION_CURRENCY, type Destination, type Region } from "@/domain/tax";

import type { Db } from "../db/client";
import { errorText, log } from "../observability/log";
import { createCart, findCart, saveCart, wasApplied } from "../repositories/cart";
import { findParts } from "../repositories/catalog";
import { findDropSkus, getStock, heldByCart, type Stock } from "../repositories/inventory";
import { findPromotion } from "../repositories/promotion";

export interface CartFailure {
  readonly code: ErrorCode;
  readonly message: string;
  /** The cart as it stands, unchanged. */
  readonly view: CartView;
}

/** Stock as this cart sees it: what its own checkout holds is still for sale to it. */
async function stockFor(db: Db, cartId: CartId | undefined, skus: readonly Sku[], now: Date) {
  const stock = await getStock(db, skus, now);
  for (const held of cartId ? await heldByCart(db, cartId, now) : []) {
    const found = stock.get(held.sku);
    if (!found) continue;
    const { inventory, preorder } = found;
    stock.set(held.sku, {
      ...found,
      ...(held.source === "stock"
        ? { inventory: { ...inventory, reserved: inventory.reserved - held.qty } }
        : preorder && { preorder: { ...preorder, reserved: preorder.reserved - held.qty } }),
    });
  }
  return stock;
}

async function readStock(
  db: Db,
  cartId: CartId | undefined,
  skus: readonly Sku[],
  now: Date,
): Promise<Map<Sku, Stock> | null> {
  try {
    return await stockFor(db, cartId, skus, now);
  } catch (error) {
    log("error", "cart.stock_read_failed", { error: errorText(error) });
    return null;
  }
}

/** Units of this SKU the whole cart may hold now. */
function cartLimit(stock: Stock, now: Date): number {
  const sellable = sellableUnits({ ...stock, now });
  return Math.min(sellable, stock.drop?.perCustomerLimit ?? MAX_LINE_QTY, MAX_LINE_QTY);
}

/** The cart's lines at today's prices, totalled by `quote()`. */
export async function priceCart(db: Db, cart: Cart | null, destination: Destination, now: Date) {
  const lines = cart?.lines ?? [];
  const skus = lines.map((line) => line.sku);
  const parts = await findParts(db, skus);
  const stock = await readStock(db, cart?.id, skus, now);
  const drops = await findDropSkus(db, skus);
  const promotion = cart?.promoCode ? await findPromotion(db, cart.promoCode) : null;

  const known = lines.flatMap((line) => {
    const part = parts.get(line.sku);
    return part ? [{ ...line, ...part, isDrop: drops.has(line.sku) }] : [];
  });
  const quoted = quote({ lines: known, destination, now, ...(promotion && { promotion }) });
  if (!quoted.ok) throw new Error(`A stored cart could not be priced: ${quoted.error.message}`);
  return { known, stock, promotion, totals: quoted.value };
}

/** The priced cart as the client gets it. */
export function toView(cart: Cart | null, priced: Awaited<ReturnType<typeof priceCart>>, now: Date): CartView {
  const lines = cart?.lines ?? [];
  const { known, stock, promotion, totals } = priced;
  const { currency } = totals;

  return {
    version: cart?.version ?? 0,
    count: countUnits(known),
    currency,
    lines: known.map((line, i) => {
      const amounts = totals.lines[i];
      const held = stock?.get(line.sku);
      const unitPrice = priceIn(line.variant, currency).amount;
      const value = held && availability({ ...held, now });
      const others = unitsOf(lines, line.sku) - line.qty;
      const limit = line.product.status === "active" && held ? cartLimit(held, now) : 0;
      return {
        sku: line.sku,
        ...(line.buildId !== undefined && { buildId: line.buildId }),
        qty: line.qty,
        name: line.product.name,
        slug: line.product.slug,
        label: variantLabel(line.variant.options),
        image: renderPath(line.product.slug, line.variant.options),
        unitPrice,
        subtotal: amounts?.subtotal.amount ?? 0,
        net: amounts?.net.amount ?? 0,
        max: stock ? Math.max(0, limit - others) : null,
        was:
          line.addedUnitPrice.currency === currency && line.addedUnitPrice.amount !== unitPrice
            ? line.addedUnitPrice.amount
            : null,
        shipWindow: value?.status === "preorder" ? value.shipWindow : null,
      };
    }),
    subtotal: totals.subtotal.amount,
    buildDiscount: totals.buildDiscount.amount,
    promoDiscount: totals.promoDiscount.amount,
    shipping: totals.shipping.amount,
    tax: totals.tax.amount,
    taxIncluded: totals.taxIncluded,
    taxPending: totals.taxPending,
    total: totals.total.amount,
    // A stored code that no longer exists is shown as expired, not dropped silently.
    promo:
      cart?.promoCode && !promotion
        ? { status: "rejected", code: cart.promoCode, reason: "expired" }
        : totals.promo,
    stockChecked: stock !== null,
  };
}

/** The cart priced by `quote()` for the region the customer is in now. */
export async function viewCart(
  db: Db,
  cart: Cart | null,
  region: Region,
  now: Date,
  destination: Destination = { region },
): Promise<CartView> {
  return toView(cart, await priceCart(db, cart, destination, now), now);
}

export async function readCart(db: Db, id: CartId | null, region: Region, now: Date): Promise<CartView> {
  return viewCart(db, id ? await findCart(db, id) : null, region, now);
}

interface Change {
  readonly lines: readonly CartLine[];
  readonly promoCode: string | undefined;
}

type Rejection = Pick<CartFailure, "code" | "message">;

const reject = (code: ErrorCode, message: string) => err<Rejection>({ code, message });

/** Refuses quantities that stock or a drop's limit cannot cover. */
async function checkUnits(
  db: Db,
  cartId: CartId | undefined,
  id: Sku,
  wanted: number,
  now: Date,
): Promise<Result<true, Rejection>> {
  const stock = (await stockFor(db, cartId, [id], now)).get(id);
  if (!stock) return reject("NOT_FOUND", "This item is not sold.");
  if (stock.drop && wanted > stock.drop.perCustomerLimit) {
    return reject("LIMIT_EXCEEDED", `This drop is limited to ${stock.drop.perCustomerLimit} per customer.`);
  }
  if (wanted > cartLimit(stock, now)) return reject("OUT_OF_STOCK", "Not enough units are left.");
  return ok(true);
}

/** Compatibility is checked again here, whatever the configurator showed. */
async function addBuild(
  db: Db,
  change: Change,
  ids: readonly Sku[],
  region: Region,
  now: Date,
  cartId: CartId | undefined,
): Promise<Result<Change, Rejection>> {
  const found = await findParts(db, ids);
  const parts = ids.flatMap((id) => found.get(id) ?? []);
  if (parts.length !== ids.length || parts.some((part) => part.product.status !== "active")) {
    return reject("NOT_FOUND", "This item is not sold.");
  }
  const shape = buildShapeError(parts);
  if (shape || new Set(ids).size !== ids.length) return reject("VALIDATION", shape ?? "A part is listed twice.");
  const blocker = checkBuild(parts).find((issue) => issue.severity === "block");
  if (blocker) return reject("INCOMPATIBLE_BUILD", blocker.reason);

  const buildId = crypto.randomUUID();
  let { lines } = change;
  for (const { variant } of parts) {
    const checked = await checkUnits(db, cartId, variant.sku, unitsOf(lines, variant.sku) + 1, now);
    if (!checked.ok) return checked;
    const addedUnitPrice = priceIn(variant, REGION_CURRENCY[region]);
    lines = addLine(lines, { sku: variant.sku, qty: 1, buildId, addedUnitPrice });
  }
  return ok({ ...change, lines });
}

async function apply(
  db: Db,
  change: Change,
  action: CartAction,
  region: Region,
  now: Date,
  cartId: CartId | undefined,
): Promise<Result<Change, Rejection>> {
  if (action.type === "promo") {
    if (action.code === null) return ok({ ...change, promoCode: undefined });
    const code = normalizeCode(action.code);
    if (!(await findPromotion(db, code))) return reject("PROMO_INVALID", "No such code.");
    return ok({ ...change, promoCode: code });
  }

  if (action.type === "addBuild") return addBuild(db, change, action.parts.map(sku), region, now, cartId);

  const id = sku(action.sku);

  if (action.type === "add") {
    const part = (await findParts(db, [id])).get(id);
    if (!part || part.product.status !== "active") return reject("NOT_FOUND", "This item is not sold.");
    const checked = await checkUnits(db, cartId, id, unitsOf(change.lines, id) + action.qty, now);
    if (!checked.ok) return checked;
    const addedUnitPrice = priceIn(part.variant, REGION_CURRENCY[region]);
    return ok({ ...change, lines: addLine(change.lines, { sku: id, qty: action.qty, addedUnitPrice }) });
  }

  const key = { sku: id, buildId: action.buildId };
  const line = findLine(change.lines, key);
  if (!line) return reject("NOT_FOUND", "This item is not in the cart.");
  if (action.type === "remove") return ok({ ...change, lines: removeLine(change.lines, key) });

  // Lowering a quantity is always allowed, even when stock no longer covers it.
  if (action.qty > line.qty) {
    const checked = await checkUnits(db, cartId, id, unitsOf(change.lines, id) - line.qty + action.qty, now);
    if (!checked.ok) return checked;
  }
  return ok({ ...change, lines: setLineQty(change.lines, key, action.qty) });
}

export interface ChangeInput {
  readonly id: CartId | null;
  readonly version: number;
  readonly requestKey: string;
  readonly action: CartAction;
  readonly region: Region;
  readonly now: Date;
}

/**
 * Applies one change. A repeated `requestKey` answers with the cart without
 * applying it again; a stale `version` is refused.
 */
export async function changeCart(
  db: Db,
  { id, version, requestKey, action, region, now }: ChangeInput,
): Promise<Result<{ id: CartId; view: CartView }, CartFailure>> {
  const found = id ? await findCart(db, id) : null;
  const refuse = async ({ code, message }: Rejection, cart: Cart | null) =>
    err<CartFailure>({ code, message, view: await viewCart(db, cart, region, now) });
  const conflict: Rejection = { code: "VERSION_CONFLICT", message: "The cart changed since it was read." };

  if (found && (await wasApplied(db, found.id, requestKey))) {
    return ok({ id: found.id, view: await viewCart(db, found, region, now) });
  }
  if ((found?.version ?? 0) !== version) return refuse(conflict, found);

  const changed = await apply(db, { lines: found?.lines ?? [], promoCode: found?.promoCode }, action, region, now, found?.id);
  if (!changed.ok) return refuse(changed.error, found);

  const cart = found ?? (await createCart(db, { region, now }));
  const saved = await saveCart(
    db,
    {
      id: cart.id,
      version: cart.version,
      region,
      lines: changed.value.lines,
      ...(changed.value.promoCode !== undefined && { promoCode: changed.value.promoCode }),
    },
    now,
    requestKey,
  );
  // Someone saved the cart between the read above and this write.
  if (!saved.ok) return refuse(conflict, await findCart(db, cart.id));
  return ok({ id: cart.id, view: await viewCart(db, saved.value, region, now) });
}
