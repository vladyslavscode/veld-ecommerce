import type { Sku } from "./catalog";
import type { Money } from "./money";
import type { Region } from "./tax";

declare const brand: unique symbol;
export type CartId = string & { readonly [brand]: "CartId" };

export const cartId = (value: string): CartId => value as CartId;

export interface CartLine {
  readonly sku: Sku;
  readonly qty: number;
  readonly buildId?: string;
  /** Price the customer saw when adding the line; used to report changes. */
  readonly addedUnitPrice: Money;
}

export interface Cart {
  readonly id: CartId;
  /** Grows with every saved change. */
  readonly version: number;
  readonly region: Region;
  readonly promoCode?: string;
  readonly lines: readonly CartLine[];
}
