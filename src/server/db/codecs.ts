import "server-only";

import { z } from "zod";

import { sku } from "@/domain/catalog";

// Shapes of the JSON columns. The database is an external boundary: what comes
// back is parsed, not cast.

const format = z.enum(["6x6", "6x9", "4x5"]);
const mount = z.enum(["V1", "V2"]);
const region = z.enum(["US", "UK", "EU"]);
const currency = z.enum(["USD", "GBP", "EUR"]);
const whole = z.int().nonnegative();
const perCurrency = z.object({ USD: whole, GBP: whole, EUR: whole });
const money = z.object({ amount: z.int(), currency });

const productBase = {
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  status: z.enum(["draft", "active", "retired"]),
  specs: z.array(z.object({ label: z.string(), value: z.string() })),
};

export const productShape = z.discriminatedUnion("category", [
  z.object({
    ...productBase,
    category: z.literal("body"),
    compatibility: z.object({ mount, formats: z.array(format).min(1) }),
  }),
  z.object({
    ...productBase,
    category: z.literal("lens"),
    compatibility: z.object({ mount, focalLengthMm: z.number().positive(), imageCircleMm: z.number().positive() }),
  }),
  z.object({ ...productBase, category: z.literal("back"), compatibility: z.object({ format }) }),
  z.object({
    ...productBase,
    category: z.literal("viewfinder"),
    compatibility: z.object({ maxAngleDeg: z.number().positive() }),
  }),
  z.object({ ...productBase, category: z.literal("accessory"), compatibility: z.strictObject({}) }),
]);

export const variantOptions = z.strictObject({
  finish: z.exactOptional(z.string()),
  focalLength: z.exactOptional(z.number().positive()),
  bundle: z.exactOptional(z.string()),
});

export const promotionShape = z.object({
  code: z.string(),
  effect: z.discriminatedUnion("type", [
    z.object({ type: z.literal("percent"), percent: z.int().min(1).max(100) }),
    z.object({ type: z.literal("fixed"), amounts: perCurrency }),
    z.object({ type: z.literal("free_shipping") }),
  ]),
  startsAt: z.date(),
  endsAt: z.date(),
  minimum: z.exactOptional(perCurrency),
  regions: z.exactOptional(z.array(region)),
  excludeDrops: z.boolean(),
  excludedSkus: z.exactOptional(z.array(z.string().transform(sku))),
});

export const orderSnapshot = z.object({
  region,
  currency,
  lines: z.array(
    z.object({
      sku: z.string().transform(sku),
      name: z.string(),
      options: variantOptions,
      shipWindow: z.exactOptional(z.object({ from: z.coerce.date(), to: z.coerce.date() })),
      qty: z.int().positive(),
      unitPrice: money,
      subtotal: money,
      buildDiscount: money,
      promoDiscount: money,
      net: money,
      tax: money,
    }),
  ),
  subtotal: money,
  buildDiscount: money,
  promoDiscount: money,
  shipping: money,
  shippingTax: money,
  tax: money,
  taxIncluded: z.boolean(),
  total: money,
  promoCode: z.exactOptional(z.string()),
  address: z.object({
    name: z.string(),
    line1: z.string(),
    line2: z.exactOptional(z.string()),
    city: z.string(),
    postcode: z.string(),
    country: z.string(),
    state: z.exactOptional(z.string()),
  }),
});
