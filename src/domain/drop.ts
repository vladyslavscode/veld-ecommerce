import { formatDay, type Drop } from "./availability";
import type { Sku } from "./catalog";

export interface DropRelease extends Drop {
  readonly slug: string;
  readonly name: string;
  readonly sku: Sku;
}

export type DropPhase = "upcoming" | "live" | "ended";

export function dropPhase({ startsAt, endsAt }: Drop, now: Date): DropPhase {
  if (now.getTime() < startsAt.getTime()) return "upcoming";
  return now.getTime() < endsAt.getTime() ? "live" : "ended";
}

/** The drops still worth announcing: open ones first, then by opening time. */
export function currentDrops<T extends Drop>(drops: readonly T[], now: Date): T[] {
  return drops
    .filter((drop) => dropPhase(drop, now) !== "ended")
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

export const formatMoment = (date: Date): string => `${formatDay(date)}, ${time.format(date)} UTC`;

export function describePhase(drop: Drop, now: Date): string {
  switch (dropPhase(drop, now)) {
    case "upcoming":
      return `Opens ${formatMoment(drop.startsAt)}`;
    case "live":
      return `Open until ${formatMoment(drop.endsAt)}`;
    case "ended":
      return `Closed ${formatMoment(drop.endsAt)}`;
  }
}
