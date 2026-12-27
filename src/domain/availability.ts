import { err, ok, type DomainError, type Result } from "./result";

export interface Inventory {
  readonly onHand: number;
  readonly reserved: number;
}

export interface Drop {
  readonly startsAt: Date;
  /** Exclusive. */
  readonly endsAt: Date;
  readonly allocation: number;
  readonly perCustomerLimit: number;
}

export interface PreorderBatch {
  readonly allocation: number;
  /** Units already paid for. */
  readonly sold: number;
  /** Units held by checkouts in progress. */
  readonly reserved: number;
  readonly shipWindow: { readonly from: Date; readonly to: Date };
}

export type Availability =
  | { readonly status: "in_stock" }
  | { readonly status: "low_stock"; readonly left: number }
  | { readonly status: "preorder"; readonly left: number; readonly shipWindow: PreorderBatch["shipWindow"] }
  | { readonly status: "drop_upcoming"; readonly startsAt: Date }
  | { readonly status: "drop_live"; readonly left: number; readonly endsAt: Date; readonly perCustomerLimit: number }
  | { readonly status: "reserved_out" }
  | { readonly status: "sold_out" };

export const LOW_STOCK_THRESHOLD = 3;

/** How long a checkout holds its units. */
export const RESERVATION_TTL_MS = 15 * 60 * 1000;

export const availableUnits = ({ onHand, reserved }: Inventory): number => Math.max(0, onHand - reserved);

export interface AvailabilityInput {
  readonly inventory: Inventory;
  readonly drop?: Drop;
  readonly preorder?: PreorderBatch;
  readonly now: Date;
}

export function availability({ inventory, drop, preorder, now }: AvailabilityInput): Availability {
  const available = availableUnits(inventory);
  // Stock exists but other customers hold all of it: it may come back.
  const empty: Availability = inventory.onHand > 0 ? { status: "reserved_out" } : { status: "sold_out" };

  if (drop) {
    if (now.getTime() < drop.startsAt.getTime()) return { status: "drop_upcoming", startsAt: drop.startsAt };
    // A drop is a limited run: nothing is sold once it closes.
    if (now.getTime() >= drop.endsAt.getTime()) return { status: "sold_out" };
    if (available === 0) return empty;
    return {
      status: "drop_live",
      left: Math.min(available, drop.allocation),
      endsAt: drop.endsAt,
      perCustomerLimit: drop.perCustomerLimit,
    };
  }

  if (available > 0) {
    return available <= LOW_STOCK_THRESHOLD ? { status: "low_stock", left: available } : { status: "in_stock" };
  }
  if (inventory.onHand > 0) return empty;

  if (preorder) {
    const left = preorder.allocation - preorder.sold - preorder.reserved;
    if (left > 0) return { status: "preorder", left, shipWindow: preorder.shipWindow };
    if (preorder.sold < preorder.allocation) return { status: "reserved_out" };
  }
  return empty;
}

// Best first: what a product card says when its variants differ.
const PREFERENCE: readonly Availability["status"][] = [
  "in_stock",
  "low_stock",
  "drop_live",
  "preorder",
  "drop_upcoming",
  "reserved_out",
  "sold_out",
];

export const bestAvailability = (options: readonly Availability[]): Availability | undefined =>
  [...options].sort((a, b) => PREFERENCE.indexOf(a.status) - PREFERENCE.indexOf(b.status))[0];

/** Whether a unit can be had now, without waiting. */
export const isAvailableNow = ({ status }: Availability): boolean =>
  status === "in_stock" || status === "low_stock" || status === "drop_live";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export const formatDay = (date: Date): string => day.format(date);

export interface AvailabilityLabel {
  readonly tone: "ok" | "warn" | "danger" | "neutral";
  readonly label: string;
}

export function describeAvailability(value: Availability): AvailabilityLabel {
  switch (value.status) {
    case "in_stock":
      return { tone: "ok", label: "In stock" };
    case "low_stock":
      return { tone: "warn", label: `Low stock, ${value.left} left` };
    case "drop_live":
      return { tone: "warn", label: `Drop open, ${value.left} left` };
    case "preorder":
      return { tone: "neutral", label: `Preorder, ships from ${formatDay(value.shipWindow.from)}` };
    case "drop_upcoming":
      return { tone: "neutral", label: `Drops ${formatDay(value.startsAt)}` };
    case "reserved_out":
      return { tone: "neutral", label: "Held in checkouts" };
    case "sold_out":
      return { tone: "danger", label: "Sold out" };
  }
}

/** `held` counts units already in the cart or bought under the same email. */
export function checkDropLimit(drop: Drop, requested: number, held: number): Result<number, DomainError> {
  const remaining = Math.max(0, drop.perCustomerLimit - held);
  if (requested <= remaining) return ok(requested);
  return err({
    code: "LIMIT_EXCEEDED",
    message: `This drop is limited to ${drop.perCustomerLimit} per customer.`,
    limit: drop.perCustomerLimit,
    remaining,
  });
}

/** How many units one customer could buy right now, drop limit not counted. */
export function sellableUnits(input: AvailabilityInput): number {
  const value = availability(input);
  switch (value.status) {
    case "in_stock":
      return availableUnits(input.inventory);
    case "low_stock":
    case "drop_live":
    case "preorder":
      return value.left;
    case "drop_upcoming":
    case "reserved_out":
    case "sold_out":
      return 0;
  }
}
