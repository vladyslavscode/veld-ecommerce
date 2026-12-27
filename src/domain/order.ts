import type { CartId } from "./cart";
import type { VariantOptions } from "./catalog";
import type { Currency, Money } from "./money";
import type { QuotedLine } from "./pricing";
import type { Region } from "./tax";

declare const brand: unique symbol;
export type OrderId = string & { readonly [brand]: "OrderId" };

export const orderId = (value: string): OrderId => value as OrderId;

export type OrderStatus = "pending" | "paid" | "failed" | "refunded";

/** Why a payment was sent back instead of being kept. */
export type RefundReason = "sold_out" | "limit" | "duplicate" | "amount";

export interface Address {
  readonly name: string;
  readonly line1: string;
  readonly line2?: string;
  readonly city: string;
  readonly postcode: string;
  readonly country: string;
  readonly state?: string;
}

export interface OrderLine extends QuotedLine {
  readonly name: string;
  readonly options: VariantOptions;
  /** Set for preorder lines, which ship apart. */
  readonly shipWindow?: { readonly from: Date; readonly to: Date };
}

/** Everything the order page shows. Written once; later catalog changes do not touch it. */
export interface OrderSnapshot {
  readonly region: Region;
  readonly currency: Currency;
  readonly lines: readonly OrderLine[];
  readonly subtotal: Money;
  readonly buildDiscount: Money;
  readonly promoDiscount: Money;
  readonly shipping: Money;
  readonly shippingTax: Money;
  readonly tax: Money;
  readonly taxIncluded: boolean;
  readonly total: Money;
  readonly promoCode?: string;
  readonly address: Address;
}

export interface Order {
  readonly id: OrderId;
  /** Secret part of the order page link. */
  readonly publicToken: string;
  readonly cartId: CartId;
  readonly status: OrderStatus;
  readonly email: string;
  readonly snapshot: OrderSnapshot;
  readonly createdAt: Date;
  readonly cartVersion: number;
  readonly paymentId?: string;
  readonly refundReason?: RefundReason;
}

/** Drop limits compare this form of the address. */
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();
