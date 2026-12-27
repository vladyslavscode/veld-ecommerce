import type { Sku } from "./catalog";
import { min, money, PPM, rateOf, zero, type Currency, type Money } from "./money";
import { err, ok, type Result } from "./result";
import type { Region } from "./tax";

export type PromotionEffect =
  | { readonly type: "percent"; readonly percent: number }
  | { readonly type: "fixed"; readonly amounts: Readonly<Record<Currency, number>> }
  | { readonly type: "free_shipping" };

export interface Promotion {
  /** Stored in upper case. */
  readonly code: string;
  readonly effect: PromotionEffect;
  readonly startsAt: Date;
  /** Exclusive. */
  readonly endsAt: Date;
  /** Minimum eligible subtotal, per currency. */
  readonly minimum?: Readonly<Record<Currency, number>>;
  /** All regions when omitted. */
  readonly regions?: readonly Region[];
  readonly excludeDrops: boolean;
  readonly excludedSkus?: readonly Sku[];
}

export type PromoRejection = "not_started" | "expired" | "region" | "no_eligible_items" | "minimum";

export const normalizeCode = (code: string): string => code.trim().toUpperCase();

export function isEligible(promotion: Promotion, line: { readonly sku: Sku; readonly isDrop: boolean }): boolean {
  if (line.isDrop && promotion.excludeDrops) return false;
  return !promotion.excludedSkus?.includes(line.sku);
}

export interface PromotionContext {
  readonly now: Date;
  readonly region: Region;
  /** Eligible lines only, after other discounts. */
  readonly eligibleSubtotal: Money;
}

export function validatePromotion(promotion: Promotion, context: PromotionContext): Result<Promotion, PromoRejection> {
  const { now, region, eligibleSubtotal } = context;
  if (now.getTime() < promotion.startsAt.getTime()) return err("not_started");
  if (now.getTime() >= promotion.endsAt.getTime()) return err("expired");
  if (promotion.regions && !promotion.regions.includes(region)) return err("region");
  if (eligibleSubtotal.amount === 0) return err("no_eligible_items");
  if (promotion.minimum && eligibleSubtotal.amount < promotion.minimum[eligibleSubtotal.currency]) return err("minimum");
  return ok(promotion);
}

/** Discount on merchandise. Never larger than the eligible subtotal. */
export function merchandiseDiscount(effect: PromotionEffect, eligibleSubtotal: Money): Money {
  switch (effect.type) {
    case "percent":
      return min(rateOf(eligibleSubtotal, (effect.percent * PPM) / 100), eligibleSubtotal);
    case "fixed":
      return min(money(effect.amounts[eligibleSubtotal.currency], eligibleSubtotal.currency), eligibleSubtotal);
    case "free_shipping":
      return zero(eligibleSubtotal.currency);
  }
}
