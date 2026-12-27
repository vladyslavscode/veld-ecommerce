import { includedRateOf, rateOf, zero, type Currency, type Money, type Ppm } from "./money";

export type Region = "US" | "UK" | "EU";

export const REGION_CURRENCY: Readonly<Record<Region, Currency>> = { US: "USD", UK: "GBP", EU: "EUR" };

export type EuCountry = "DE" | "FR" | "NL" | "IE" | "ES" | "IT" | "SE";

/**
 * Demonstration rates. Standard VAT was compared with europa.eu "Your Europe"
 * and gov.uk, US state rates with the Tax Foundation's midyear 2026 table (not an
 * official source) and DC's Office of Tax and Revenue. US figures are state base
 * rates only: county and city taxes are ignored. A real store needs Stripe Tax or
 * an equivalent service.
 */
export const TAX_TABLE = {
  checkedOn: "2026-12-27",
  uk: 200_000,
  eu: {
    DE: 190_000,
    FR: 200_000,
    NL: 210_000,
    IE: 230_000,
    ES: 210_000,
    IT: 220_000,
    SE: 250_000,
  } satisfies Record<EuCountry, Ppm>,
  us: {
    AL: 40_000, AK: 0, AZ: 56_000, AR: 65_000, CA: 72_500, CO: 29_000, CT: 63_500, DE: 0, DC: 60_000,
    FL: 60_000, GA: 40_000, HI: 40_000, ID: 60_000, IL: 62_500, IN: 70_000, IA: 60_000, KS: 65_000,
    KY: 60_000, LA: 50_000, ME: 55_000, MD: 60_000, MA: 62_500, MI: 60_000, MN: 68_750, MS: 70_000,
    MO: 42_250, MT: 0, NE: 55_000, NV: 68_500, NH: 0, NJ: 66_250, NM: 48_750, NY: 40_000, NC: 47_500,
    ND: 50_000, OH: 57_500, OK: 45_000, OR: 0, PA: 60_000, RI: 70_000, SC: 60_000, SD: 42_000,
    TN: 70_000, TX: 62_500, UT: 61_000, VT: 60_000, VA: 53_000, WA: 65_000, WV: 60_000, WI: 50_000,
    WY: 40_000,
  },
} as const;

export type UsState = keyof typeof TAX_TABLE.us;

/** State and country are unknown until the customer enters an address. */
export type Destination =
  | { readonly region: "US"; readonly state?: UsState }
  | { readonly region: "UK" }
  | { readonly region: "EU"; readonly country?: EuCountry };

export interface TaxRule {
  /** True when displayed prices already contain the tax (VAT). */
  readonly included: boolean;
  /** `null` while the address is not known. */
  readonly rate: Ppm | null;
}

export function taxRule(destination: Destination): TaxRule {
  switch (destination.region) {
    case "US":
      return { included: false, rate: destination.state ? TAX_TABLE.us[destination.state] : null };
    case "UK":
      return { included: true, rate: TAX_TABLE.uk };
    case "EU":
      return { included: true, rate: destination.country ? TAX_TABLE.eu[destination.country] : null };
  }
}

export function taxOn(amount: Money, { included, rate }: TaxRule): Money {
  if (rate === null) return zero(amount.currency);
  return included ? includedRateOf(amount, rate) : rateOf(amount, rate);
}
