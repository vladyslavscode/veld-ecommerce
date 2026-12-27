import * as z from "zod/mini";

import { MAX_LINE_QTY } from "@/domain/cart";

const whole = z.int().check(z.nonnegative());
const qty = z.int().check(z.minimum(1), z.maximum(MAX_LINE_QTY));
const sku = z.string().check(z.minLength(1), z.maxLength(40));
const buildId = z.optional(z.string().check(z.maxLength(64)));
const date = z.coerce.date();

/** Body, lens, back, viewfinder and one of each accessory. */
export const MAX_BUILD_PARTS = 12;

/** The UUID in the cart cookie. */
export const cartCookie = z.uuid();

export const idempotencyKey = z.string().check(z.minLength(8), z.maxLength(100));

export const cartAction = z.discriminatedUnion("type", [
  z.object({ type: z.literal("add"), sku, qty }),
  /** A configured camera: the parts go in together and share a build id. */
  z.object({ type: z.literal("addBuild"), parts: z.array(sku).check(z.minLength(3), z.maxLength(MAX_BUILD_PARTS)) }),
  z.object({ type: z.literal("setQty"), sku, buildId, qty }),
  z.object({ type: z.literal("remove"), sku, buildId }),
  z.object({ type: z.literal("promo"), code: z.nullable(z.string().check(z.minLength(1), z.maxLength(40))) }),
]);

export type CartAction = z.infer<typeof cartAction>;

/** `version` is the cart the customer was looking at; 0 before there is one. */
export const cartRequest = z.object({ version: whole, action: cartAction });

const line = z.object({
  sku,
  buildId,
  qty: z.int(),
  name: z.string(),
  slug: z.string(),
  label: z.string(),
  image: z.string(),
  unitPrice: whole,
  subtotal: whole,
  net: whole,
  /** Largest quantity this line can have now; `null` when stock is unknown. */
  max: z.nullable(whole),
  /** Price when the line was added, if it has changed since. */
  was: z.nullable(whole),
  /** Set for preorder lines, which ship apart. */
  shipWindow: z.nullable(z.object({ from: date, to: date })),
});

export type CartViewLine = z.infer<typeof line>;

const promo = z.discriminatedUnion("status", [
  z.object({ status: z.literal("none") }),
  z.object({ status: z.literal("applied"), code: z.string() }),
  z.object({
    status: z.literal("rejected"),
    code: z.string(),
    reason: z.enum(["not_started", "expired", "region", "no_eligible_items", "minimum"]),
  }),
]);

/** Everything a cart shows, amounts in minor units. The client adds nothing up. */
export const cartView = z.object({
  version: whole,
  count: whole,
  currency: z.enum(["USD", "GBP", "EUR"]),
  lines: z.array(line),
  subtotal: whole,
  buildDiscount: whole,
  promoDiscount: whole,
  shipping: whole,
  tax: whole,
  taxIncluded: z.boolean(),
  taxPending: z.boolean(),
  total: whole,
  promo,
  stockChecked: z.boolean(),
});

export type CartView = z.infer<typeof cartView>;

export const cartResponse = z.object({ data: cartView });

/** What a rejected change sends along, so the client can show the cart as it is. */
export const cartErrorDetails = z.object({ cart: cartView });
