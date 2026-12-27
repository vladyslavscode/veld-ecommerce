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

export const MAX_LINE_QTY = 99;

export interface LineKey {
  readonly sku: Sku;
  readonly buildId?: string | undefined;
}

const isLine = (line: CartLine, key: LineKey): boolean => line.sku === key.sku && line.buildId === key.buildId;

export const findLine = (lines: readonly CartLine[], key: LineKey): CartLine | undefined =>
  lines.find((line) => isLine(line, key));

export const unitsOf = (lines: readonly CartLine[], sku: Sku): number =>
  lines.reduce((total, line) => (line.sku === sku ? total + line.qty : total), 0);

export const countUnits = (lines: readonly { readonly qty: number }[]): number =>
  lines.reduce((total, line) => total + line.qty, 0);

/** Adds to the line with the same SKU and build, which keeps the price first seen. */
export function addLine(lines: readonly CartLine[], added: CartLine): CartLine[] {
  if (!findLine(lines, added)) return [...lines, added];
  return lines.map((line) => (isLine(line, added) ? { ...line, qty: line.qty + added.qty } : line));
}

export const setLineQty = (lines: readonly CartLine[], key: LineKey, qty: number): CartLine[] =>
  lines.map((line) => (isLine(line, key) ? { ...line, qty } : line));

export const removeLine = (lines: readonly CartLine[], key: LineKey): CartLine[] =>
  lines.filter((line) => !isLine(line, key));
