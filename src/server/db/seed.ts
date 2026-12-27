import "server-only";

import { RESERVATION_TTL_MS } from "@/domain/availability";

import type { Db } from "./client";
import {
  cartLines,
  carts,
  drops,
  inventory,
  preorderBatches,
  products,
  promotions,
  reservations,
  variants,
} from "./schema";
import { DEFAULT_STOCK, SEED_DROP_SLUGS, SEED_PRODUCTS, SEED_STATES } from "./seed-data";

const DAY = 24 * 60 * 60 * 1000;
const SEED_CART = "00000000-0000-4000-8000-000000000001";

export async function isSeeded(db: Db): Promise<boolean> {
  const found = await db.select({ id: products.id }).from(products).limit(1);
  return found.length > 0;
}

/** Fills an empty database. Every date is relative to `now`. */
export async function seed(db: Db, now: Date): Promise<void> {
  const at = (days: number) => new Date(now.getTime() + days * DAY);

  const productRows = SEED_PRODUCTS.map((product, position) => ({
    id: product.slug,
    slug: product.slug,
    name: product.name,
    category: product.category,
    status: "active" as const,
    compatibility: product.compatibility,
    specs: product.specs,
    position,
  }));
  const seeded = SEED_PRODUCTS.flatMap((product) =>
    product.variants.map((variant, position) => ({ ...variant, productId: product.slug, position })),
  );

  await db.transaction(async (tx) => {
    await tx.insert(products).values(productRows);
    await tx.insert(variants).values(
      seeded.map(({ sku, productId, options, weightGrams, price: [usd, gbp, eur], position }) => ({
        sku,
        productId,
        options,
        weightGrams,
        priceUsd: usd * 100,
        priceGbp: gbp * 100,
        priceEur: eur * 100,
        position,
      })),
    );
    await tx.insert(inventory).values(
      seeded.map(({ sku, stock = DEFAULT_STOCK }) => ({
        sku,
        onHand: stock,
        reserved: sku === SEED_STATES.held ? 1 : 0,
      })),
    );

    await tx.insert(drops).values([
      {
        slug: SEED_DROP_SLUGS.live,
        name: "Raw Brass 80mm",
        sku: SEED_STATES.liveDrop,
        startsAt: at(-1),
        endsAt: at(6),
        allocation: 30,
        perCustomerLimit: 2,
      },
      {
        slug: SEED_DROP_SLUGS.upcoming,
        name: "Signal Yellow M9",
        sku: SEED_STATES.upcomingDrop,
        startsAt: at(7),
        endsAt: at(14),
        allocation: 40,
        perCustomerLimit: 1,
      },
    ]);
    await tx
      .insert(preorderBatches)
      .values({ sku: SEED_STATES.preorder, allocation: 25, shipFrom: at(45), shipTo: at(75) });

    const window = { startsAt: at(-30), endsAt: at(90) };
    await tx.insert(promotions).values([
      { code: "FILM10", effect: { type: "percent", percent: 10 }, excludeDrops: true, ...window },
      {
        code: "FREESHIP",
        effect: { type: "free_shipping" },
        minimum: { USD: 50_000, GBP: 42_000, EUR: 50_000 },
        excludeDrops: false,
        ...window,
      },
      {
        code: "DARKSLIDE",
        effect: { type: "fixed", amounts: { USD: 5_000, GBP: 4_000, EUR: 5_000 } },
        minimum: { USD: 40_000, GBP: 35_000, EUR: 40_000 },
        regions: ["US", "UK"],
        excludeDrops: true,
        ...window,
      },
    ]);

    // Someone else's checkout, so one item shows as temporarily unavailable.
    await tx.insert(carts).values({ id: SEED_CART, region: "US", createdAt: now, updatedAt: now });
    await tx.insert(cartLines).values({
      cartId: SEED_CART,
      sku: SEED_STATES.held,
      qty: 1,
      addedUnitAmount: 64_000,
      addedCurrency: "USD",
    });
    await tx.insert(reservations).values({
      cartId: SEED_CART,
      sku: SEED_STATES.held,
      qty: 1,
      source: "stock",
      status: "active",
      expiresAt: new Date(now.getTime() + RESERVATION_TTL_MS),
    });
  });
}
