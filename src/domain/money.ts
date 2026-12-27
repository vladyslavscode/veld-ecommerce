// Money is an integer number of minor units (cents, pence) plus a currency.
// Broken invariants here are programming errors, so they throw.

export type Currency = "USD" | "GBP" | "EUR";

export interface Money {
  readonly amount: number;
  readonly currency: Currency;
}

/** A rate in parts per million: 20% is 200_000, 6.625% is 66_250. */
export type Ppm = number;

export const PPM = 1_000_000;

export function money(amount: number, currency: Currency): Money {
  if (!Number.isSafeInteger(amount)) throw new RangeError(`Money amount must be a safe integer, got ${amount}`);
  return { amount, currency };
}

export const zero = (currency: Currency): Money => money(0, currency);

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new TypeError(`Currency mismatch: ${a.currency} and ${b.currency}`);
}

export function add(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amount + b.amount, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amount - b.amount, a.currency);
}

export function sum(values: readonly Money[], currency: Currency): Money {
  return values.reduce(add, zero(currency));
}

export function multiply(value: Money, quantity: number): Money {
  return money(value.amount * quantity, value.currency);
}

export function min(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return a.amount <= b.amount ? a : b;
}

/** `value * numerator / denominator` for non-negative inputs, rounded half up. */
function ratio(value: number, numerator: number, denominator: number): number {
  const d = BigInt(denominator);
  return Number((BigInt(value) * BigInt(numerator) * 2n + d) / (d * 2n));
}

/** The share of `value` given by `rate`, for a price that does not contain it yet. */
export function rateOf(value: Money, rate: Ppm): Money {
  return money(ratio(value.amount, rate, PPM), value.currency);
}

/** The share of `gross` that is tax, for a price that already includes it. */
export function includedRateOf(gross: Money, rate: Ppm): Money {
  return money(ratio(gross.amount, rate, PPM + rate), gross.currency);
}

/**
 * Splits `total` in proportion to `weights` using the largest remainder method.
 * The shares always add up to `total`, and no share exceeds its weight while
 * `total` is not larger than the sum of the weights. Ties go to earlier entries.
 */
export function allocate(total: Money, weights: readonly number[]): Money[] {
  if (total.amount < 0 || weights.some((weight) => !Number.isSafeInteger(weight) || weight < 0)) {
    throw new RangeError("allocate expects a non-negative total and non-negative integer weights");
  }
  const whole = weights.reduce((acc, weight) => acc + BigInt(weight), 0n);
  if (whole === 0n) {
    if (total.amount !== 0) throw new RangeError("Cannot allocate a non-zero total over zero weights");
    return weights.map(() => zero(total.currency));
  }

  const parts = weights.map((weight, index) => {
    const exact = BigInt(total.amount) * BigInt(weight);
    return { index, share: exact / whole, remainder: exact % whole };
  });
  let left = BigInt(total.amount) - parts.reduce((acc, p) => acc + p.share, 0n);
  for (const p of [...parts].sort((a, b) => Number(b.remainder - a.remainder) || a.index - b.index)) {
    if (left === 0n) break;
    p.share += 1n;
    left -= 1n;
  }
  return parts.map((p) => money(Number(p.share), total.currency));
}

/** Minor units as text; whole amounts drop the ".00". */
export function formatPrice({ amount, currency }: Money): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: amount % 100 === 0 ? 0 : 2,
  }).format(amount / 100);
}
