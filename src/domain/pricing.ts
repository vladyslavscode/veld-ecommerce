import { priceIn, type Sku } from "./catalog";
import { checkBuild, isBlocked, type BuildPart } from "./compatibility";
import { add, allocate, multiply, PPM, rateOf, subtract, sum, zero, type Currency, type Money } from "./money";
import { isEligible, merchandiseDiscount, validatePromotion, type Promotion, type PromoRejection } from "./promotions";
import { err, ok, type DomainError, type Result } from "./result";
import { shippingCost } from "./shipping";
import { REGION_CURRENCY, taxOn, taxRule, type Destination } from "./tax";

export const BUILD_DISCOUNT: number = PPM / 20;

export interface QuoteLine extends BuildPart {
  readonly qty: number;
  /** Lines added together by the configurator share an id. */
  readonly buildId?: string;
  readonly isDrop: boolean;
}

export interface QuoteInput {
  readonly lines: readonly QuoteLine[];
  readonly destination: Destination;
  readonly promotion?: Promotion;
  readonly now: Date;
}

export interface QuotedLine {
  readonly sku: Sku;
  readonly qty: number;
  readonly unitPrice: Money;
  readonly subtotal: Money;
  readonly buildDiscount: Money;
  readonly promoDiscount: Money;
  /** Subtotal less both discounts. */
  readonly net: Money;
  /** Added to `net` or contained in it, see `Quote.taxIncluded`. */
  readonly tax: Money;
}

export type PromoStatus =
  | { readonly status: "none" }
  | { readonly status: "applied"; readonly code: string }
  | { readonly status: "rejected"; readonly code: string; readonly reason: PromoRejection };

export interface Quote {
  readonly currency: Currency;
  readonly lines: readonly QuotedLine[];
  readonly weightGrams: number;
  readonly subtotal: Money;
  readonly buildDiscount: Money;
  readonly promoDiscount: Money;
  readonly shipping: Money;
  readonly shippingTax: Money;
  /** Tax on merchandise and shipping together. */
  readonly tax: Money;
  readonly taxIncluded: boolean;
  /** True while the address is not precise enough to work out the tax. */
  readonly taxPending: boolean;
  readonly total: Money;
  readonly promo: PromoStatus;
}

const SET_SLOTS = ["body", "lens", "back"] as const;

/**
 * 5% off the body, lens and back of every complete, compatible build. A second
 * body without a second lens and back gets nothing.
 */
function buildDiscounts(lines: readonly QuoteLine[], currency: Currency): Money[] {
  const discounts = lines.map(() => zero(currency));
  const builds = new Map<string, number[]>();
  lines.forEach((line, index) => {
    if (line.buildId === undefined) return;
    builds.set(line.buildId, [...(builds.get(line.buildId) ?? []), index]);
  });

  for (const indexes of builds.values()) {
    const members = indexes.flatMap((index) => {
      const line = lines[index];
      return line ? [{ index, line }] : [];
    });
    const slots = SET_SLOTS.map((category) => members.filter(({ line }) => line.product.category === category));
    const sets = Math.min(...slots.map((slot) => slot.reduce((count, { line }) => count + line.qty, 0)));
    if (sets === 0 || isBlocked(checkBuild(members.map(({ line }) => line)))) continue;

    const bases = slots.flatMap((slot) => {
      let left = sets;
      return slot.map(({ index, line }) => {
        const units = Math.min(left, line.qty);
        left -= units;
        return { index, amount: priceIn(line.variant, currency).amount * units };
      });
    });
    const base = sum(
      bases.map(({ amount }) => ({ amount, currency })),
      currency,
    );
    const shares = allocate(
      rateOf(base, BUILD_DISCOUNT),
      bases.map(({ amount }) => amount),
    );
    bases.forEach(({ index }, i) => {
      discounts[index] = shares[i] ?? zero(currency);
    });
  }
  return discounts;
}

/** The only place totals are calculated. */
export function quote({ lines, destination, promotion, now }: QuoteInput): Result<Quote, DomainError> {
  const { region } = destination;
  const currency = REGION_CURRENCY[region];
  const none = zero(currency);

  if (lines.some((line) => !Number.isSafeInteger(line.qty) || line.qty < 1)) {
    return err({ code: "VALIDATION", message: "Quantity must be a positive whole number." });
  }

  // 1 and 2: line totals at current prices, then the build discount.
  const built = buildDiscounts(lines, currency);
  const priced = lines.map((line, i) => {
    const unitPrice = priceIn(line.variant, currency);
    const subtotal = multiply(unitPrice, line.qty);
    const buildDiscount = built[i] ?? none;
    return { line, unitPrice, subtotal, buildDiscount, discounted: subtotal.amount - buildDiscount.amount };
  });

  // 3 and 4: one promo code, spread over the lines it applies to.
  let promo: PromoStatus = { status: "none" };
  let promoShares = lines.map(() => none);
  let freeShipping = false;
  if (promotion) {
    const weights = priced.map((p) =>
      isEligible(promotion, { sku: p.line.variant.sku, isDrop: p.line.isDrop }) ? p.discounted : 0,
    );
    const eligibleSubtotal = { amount: weights.reduce((a, b) => a + b, 0), currency };
    const checked = validatePromotion(promotion, { now, region, eligibleSubtotal });
    if (checked.ok) {
      promo = { status: "applied", code: promotion.code };
      promoShares = allocate(merchandiseDiscount(promotion.effect, eligibleSubtotal), weights);
      freeShipping = promotion.effect.type === "free_shipping";
    } else {
      promo = { status: "rejected", code: promotion.code, reason: checked.error };
    }
  }

  // 5 and 6: shipping on the discounted total, then tax line by line.
  const rule = taxRule(destination);
  const quoted: QuotedLine[] = priced.map((p, i) => {
    const promoDiscount = promoShares[i] ?? none;
    const net = subtract(subtract(p.subtotal, p.buildDiscount), promoDiscount);
    return {
      sku: p.line.variant.sku,
      qty: p.line.qty,
      unitPrice: p.unitPrice,
      subtotal: p.subtotal,
      buildDiscount: p.buildDiscount,
      promoDiscount,
      net,
      tax: taxOn(net, rule),
    };
  });
  const pick = (key: "subtotal" | "buildDiscount" | "promoDiscount" | "net" | "tax") =>
    sum(
      quoted.map((line) => line[key]),
      currency,
    );

  const merchandise = pick("net");
  const weightGrams = lines.reduce((total, line) => total + line.variant.weightGrams * line.qty, 0);
  const shipping = freeShipping ? none : shippingCost(region, weightGrams, merchandise);
  const shippingTax = taxOn(shipping, rule);
  const tax = add(pick("tax"), shippingTax);
  const beforeTax = add(merchandise, shipping);

  // 7
  return ok({
    currency,
    lines: quoted,
    weightGrams,
    subtotal: pick("subtotal"),
    buildDiscount: pick("buildDiscount"),
    promoDiscount: pick("promoDiscount"),
    shipping,
    shippingTax,
    tax,
    taxIncluded: rule.included,
    taxPending: rule.rate === null,
    total: rule.included ? beforeTax : add(beforeTax, tax),
    promo,
  });
}
