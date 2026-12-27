// How a priced cart or order is laid out for reading. No sums are made here.
import { formatDay } from "./availability";
import { formatPrice, money, type Currency } from "./money";

export interface Amounts {
  readonly currency: Currency;
  readonly subtotal: number;
  readonly buildDiscount: number;
  readonly promoDiscount: number;
  readonly shipping: number;
  readonly tax: number;
  readonly taxIncluded: boolean;
  /** True while the address is not known well enough to work out the tax. */
  readonly taxPending: boolean;
  readonly total: number;
}

export interface TotalRows {
  readonly rows: readonly (readonly [string, string])[];
  readonly total: readonly [string, string];
}

export function totalRows(amounts: Amounts): TotalRows {
  const price = (amount: number) => formatPrice(money(amount, amounts.currency));
  const rows: (readonly [string, string])[] = [["Subtotal", price(amounts.subtotal)]];
  if (amounts.buildDiscount > 0) rows.push(["Complete build, 5% off", `−${price(amounts.buildDiscount)}`]);
  if (amounts.promoDiscount > 0) rows.push(["Promo code", `−${price(amounts.promoDiscount)}`]);
  rows.push(["Shipping", amounts.shipping === 0 ? "Free" : price(amounts.shipping)]);
  if (!amounts.taxIncluded) {
    rows.push(["Sales tax", amounts.taxPending ? "Calculated at checkout" : price(amounts.tax)]);
  }
  const term = amounts.taxPending && !amounts.taxIncluded ? "Total before tax" : "Total";
  return { rows, total: [term, price(amounts.total)] };
}

interface Shipped {
  readonly shipWindow?: { readonly from: Date; readonly to: Date } | null | undefined;
}

/** Two parcels when something is on preorder. */
export function shipments<Line extends Shipped>(
  lines: readonly Line[],
): { readonly title: string | undefined; readonly lines: readonly Line[] }[] {
  const later = lines.filter((line) => line.shipWindow);
  if (later.length === 0) return [{ title: undefined, lines }];
  const now = lines.filter((line) => !line.shipWindow);
  const from = new Date(Math.max(...later.map((line) => line.shipWindow?.from.getTime() ?? 0)));
  const to = new Date(Math.max(...later.map((line) => line.shipWindow?.to.getTime() ?? 0)));
  return [
    ...(now.length > 0 ? [{ title: "Ships now", lines: now }] : []),
    { title: `Preorder, ships ${formatDay(from)} to ${formatDay(to)}`, lines: later },
  ];
}
