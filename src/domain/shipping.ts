import { money, zero, type Money } from "./money";
import { REGION_CURRENCY, type Region } from "./tax";

interface ShippingZone {
  /** Flat price up to each weight, lightest first. */
  readonly tiers: readonly { readonly upToGrams: number; readonly price: number }[];
  /** Added for every started kilogram above the last tier. */
  readonly extraPerKg: number;
  /** Merchandise total, after discounts, from which shipping is free. */
  readonly freeFrom: number;
}

/** Demonstration rates in minor units of the region's currency. */
export const SHIPPING_ZONES: Readonly<Record<Region, ShippingZone>> = {
  US: {
    tiers: [
      { upToGrams: 500, price: 900 },
      { upToGrams: 2000, price: 1600 },
      { upToGrams: 5000, price: 2800 },
    ],
    extraPerKg: 500,
    freeFrom: 250_000,
  },
  UK: {
    tiers: [
      { upToGrams: 500, price: 700 },
      { upToGrams: 2000, price: 1200 },
      { upToGrams: 5000, price: 2200 },
    ],
    extraPerKg: 400,
    freeFrom: 200_000,
  },
  EU: {
    tiers: [
      { upToGrams: 500, price: 900 },
      { upToGrams: 2000, price: 1500 },
      { upToGrams: 5000, price: 2600 },
    ],
    extraPerKg: 450,
    freeFrom: 230_000,
  },
};

export function shippingCost(region: Region, weightGrams: number, merchandise: Money): Money {
  const currency = REGION_CURRENCY[region];
  const { tiers, extraPerKg, freeFrom } = SHIPPING_ZONES[region];
  if (weightGrams <= 0 || merchandise.amount >= freeFrom) return zero(currency);

  const tier = tiers.find((t) => weightGrams <= t.upToGrams);
  if (tier) return money(tier.price, currency);

  const last = tiers[tiers.length - 1] ?? { upToGrams: 0, price: 0 };
  return money(last.price + Math.ceil((weightGrams - last.upToGrams) / 1000) * extraPerKg, currency);
}
