import "server-only";

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

const moment = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const category = pgEnum("category", ["body", "lens", "back", "viewfinder", "accessory"]);
export const productStatus = pgEnum("product_status", ["draft", "active", "retired"]);
export const region = pgEnum("region", ["US", "UK", "EU"]);
export const currency = pgEnum("currency", ["USD", "GBP", "EUR"]);
/** Which counter a reservation holds units on. */
export const reservationSource = pgEnum("reservation_source", ["stock", "preorder"]);
export const reservationStatus = pgEnum("reservation_status", ["active", "committed", "released"]);
export const orderStatus = pgEnum("order_status", ["pending", "paid", "failed", "refunded"]);
export const refundReason = pgEnum("refund_reason", ["sold_out", "limit", "duplicate", "amount"]);

export const products = pgTable("products", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: category("category").notNull(),
  status: productStatus("status").notNull(),
  compatibility: jsonb("compatibility").notNull(),
  specs: jsonb("specs").notNull(),
  /** Catalog order within a category. */
  position: integer("position").notNull(),
});

export const variants = pgTable(
  "variants",
  {
    sku: text("sku").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    options: jsonb("options").notNull(),
    weightGrams: integer("weight_grams").notNull(),
    // Minor units, set per currency.
    priceUsd: integer("price_usd").notNull(),
    priceGbp: integer("price_gbp").notNull(),
    priceEur: integer("price_eur").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    index("variants_product_id_idx").on(t.productId),
    check("variants_weight_positive", sql`${t.weightGrams} > 0`),
    check("variants_prices_non_negative", sql`${t.priceUsd} >= 0 and ${t.priceGbp} >= 0 and ${t.priceEur} >= 0`),
  ],
);

const skuColumn = () =>
  text("sku")
    .notNull()
    .references(() => variants.sku, { onDelete: "cascade" });

export const inventory = pgTable(
  "inventory",
  {
    sku: skuColumn().primaryKey(),
    onHand: integer("on_hand").notNull(),
    reserved: integer("reserved").notNull().default(0),
  },
  (t) => [check("inventory_reserved_within_stock", sql`${t.reserved} >= 0 and ${t.reserved} <= ${t.onHand}`)],
);

export const drops = pgTable(
  "drops",
  {
    slug: text("slug").primaryKey(),
    name: text("name").notNull(),
    sku: skuColumn().unique(),
    startsAt: moment("starts_at").notNull(),
    endsAt: moment("ends_at").notNull(),
    allocation: integer("allocation").notNull(),
    perCustomerLimit: integer("per_customer_limit").notNull(),
  },
  (t) => [
    check("drops_window", sql`${t.startsAt} < ${t.endsAt}`),
    check("drops_quantities_positive", sql`${t.allocation} > 0 and ${t.perCustomerLimit} > 0`),
  ],
);

export const preorderBatches = pgTable(
  "preorder_batches",
  {
    sku: skuColumn().primaryKey(),
    allocation: integer("allocation").notNull(),
    sold: integer("sold").notNull().default(0),
    reserved: integer("reserved").notNull().default(0),
    shipFrom: moment("ship_from").notNull(),
    shipTo: moment("ship_to").notNull(),
  },
  (t) => [
    check(
      "preorder_within_allocation",
      sql`${t.sold} >= 0 and ${t.reserved} >= 0 and ${t.sold} + ${t.reserved} <= ${t.allocation}`,
    ),
    check("preorder_ship_window", sql`${t.shipFrom} <= ${t.shipTo}`),
  ],
);

export const promotions = pgTable("promotions", {
  code: text("code").primaryKey(),
  effect: jsonb("effect").notNull(),
  startsAt: moment("starts_at").notNull(),
  endsAt: moment("ends_at").notNull(),
  minimum: jsonb("minimum"),
  regions: jsonb("regions"),
  excludeDrops: boolean("exclude_drops").notNull(),
  excludedSkus: jsonb("excluded_skus"),
});

export const carts = pgTable("carts", {
  id: text("id").primaryKey(),
  version: integer("version").notNull().default(1),
  region: region("region").notNull(),
  promoCode: text("promo_code"),
  createdAt: moment("created_at").notNull(),
  updatedAt: moment("updated_at").notNull(),
});

export const cartLines = pgTable(
  "cart_lines",
  {
    id: serial("id").primaryKey(),
    cartId: text("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    sku: skuColumn(),
    qty: integer("qty").notNull(),
    buildId: text("build_id"),
    addedUnitAmount: integer("added_unit_amount").notNull(),
    addedCurrency: currency("added_currency").notNull(),
  },
  (t) => [
    unique("cart_lines_one_per_sku_and_build").on(t.cartId, t.sku, t.buildId).nullsNotDistinct(),
    check("cart_lines_qty_positive", sql`${t.qty} > 0`),
  ],
);

/** Idempotency keys of the changes already applied to a cart. */
export const cartRequests = pgTable(
  "cart_requests",
  {
    cartId: text("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    createdAt: moment("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.cartId, t.key] })],
);

export const reservations = pgTable(
  "reservations",
  {
    id: serial("id").primaryKey(),
    cartId: text("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    sku: skuColumn(),
    qty: integer("qty").notNull(),
    source: reservationSource("source").notNull(),
    status: reservationStatus("status").notNull(),
    expiresAt: moment("expires_at").notNull(),
    /** The order paying for these units. No foreign key: the order is written after them. */
    orderId: text("order_id"),
  },
  (t) => [
    index("reservations_sku_status_idx").on(t.sku, t.status),
    index("reservations_cart_status_idx").on(t.cartId, t.status),
    index("reservations_order_idx").on(t.orderId),
    check("reservations_qty_positive", sql`${t.qty} > 0`),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    publicToken: text("public_token").notNull().unique(),
    // No foreign key: an order outlives its cart.
    cartId: text("cart_id").notNull(),
    status: orderStatus("status").notNull(),
    email: text("email").notNull(),
    emailNormalized: text("email_normalized").notNull(),
    snapshot: jsonb("snapshot").notNull(),
    createdAt: moment("created_at").notNull(),
    cartVersion: integer("cart_version").notNull().default(0),
    /** `Idempotency-Key` of the request that started the payment. */
    checkoutKey: text("checkout_key"),
    /** Hash of what was ordered, to hand the same order to a repeated checkout. */
    fingerprint: text("fingerprint"),
    paymentId: text("payment_id").unique(),
    refundReason: refundReason("refund_reason"),
  },
  (t) => [
    index("orders_email_idx").on(t.emailNormalized),
    unique("orders_one_per_checkout_key").on(t.cartId, t.checkoutKey),
  ],
);

/** Payment events already handled, so a redelivery changes nothing. */
export const paymentEvents = pgTable("payment_events", {
  id: text("id").primaryKey(),
  createdAt: moment("created_at").notNull(),
});

/** Units per order, for drop limits. No foreign key to variants: history stays. */
export const orderLines = pgTable(
  "order_lines",
  {
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    lineNo: integer("line_no").notNull(),
    sku: text("sku").notNull(),
    qty: integer("qty").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.lineNo] }), index("order_lines_sku_idx").on(t.sku)],
);

/** Requests per client in the current window. `key` holds a hash, not the address. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: moment("window_start").notNull(),
  hits: integer("hits").notNull(),
});
