"use client";

import { useQuery } from "@tanstack/react-query";

import { availabilityResponse } from "@/contracts/availability";
import { describeAvailability, formatDay, type Availability } from "@/domain/availability";
import { Button } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";
import { Status } from "@/ui/status";

const REFRESH_MS = 30_000;

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const moment = (date: Date) => `${formatDay(date)}, ${time.format(date)} UTC`;

function explain(value: Availability): string | undefined {
  switch (value.status) {
    case "preorder":
      return `Ships between ${formatDay(value.shipWindow.from)} and ${formatDay(value.shipWindow.to)}. Charged in full when you order. ${value.left} left in this batch.`;
    case "drop_upcoming":
      return `Sales open ${moment(value.startsAt)}.`;
    case "drop_live":
      return `Limit of ${value.perCustomerLimit} per customer. Closes ${moment(value.endsAt)}.`;
    case "reserved_out":
      return "Every unit is in another customer's checkout. Some may come back within 15 minutes.";
    case "sold_out":
      return "This version is not available.";
    default:
      return undefined;
  }
}

const actionLabel = (value: Availability | undefined) =>
  value?.status === "preorder" ? "Preorder" : "Add to cart";

async function fetchAvailability(skus: readonly string[], signal: AbortSignal) {
  const response = await fetch(`/api/availability?skus=${encodeURIComponent(skus.join(","))}`, { signal });
  if (!response.ok) throw new Error(`Availability request failed with ${response.status}`);
  return availabilityResponse.parse(await response.json()).data;
}

/**
 * Live stock of the selected version, and the bar with its price and action.
 * `initial` is what the server saw; without it the client asks itself.
 */
export function Purchase({
  skus,
  selected,
  price,
  initial,
}: {
  skus: readonly string[];
  selected: string;
  price: string;
  initial: Record<string, Availability> | undefined;
}) {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["availability", ...skus],
    queryFn: ({ signal }) => fetchAvailability(skus, signal),
    ...(initial && { initialData: initial }),
    staleTime: REFRESH_MS / 2,
    refetchInterval: REFRESH_MS,
    retry: 1,
  });
  const value = data?.[selected];
  const detail = value && explain(value);

  return (
    <>
      <div className="min-h-20" role="status">
        {value ? (
          <>
            <Status {...describeAvailability(value)} />
            {detail && <p className="mt-1 text-15 text-ink-2">{detail}</p>}
          </>
        ) : isError ? (
          <Status tone="neutral" label="Availability unknown" />
        ) : (
          <>
            <span className="sr-only">Checking stock</span>
            <Skeleton className="h-6 w-32" />
          </>
        )}
        {isError && (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <p className="text-15 text-warn">
              {value ? "Stock could not be refreshed. This may be out of date." : "Stock did not load."}
            </p>
            <Button variant="secondary" aria-disabled={isFetching} onClick={() => void refetch()}>
              Try again
            </Button>
          </div>
        )}
      </div>

      <div
        data-buy-bar
        className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-4 border-t border-line bg-surface px-4 py-3 lg:static lg:mt-4 lg:flex-col lg:items-stretch lg:border-0 lg:bg-transparent lg:p-0"
      >
        <p className="type-spec text-21 lg:sr-only">{price}</p>
        <div className="lg:flex lg:flex-col">
          {/* The cart arrives in the next build step. */}
          <Button aria-disabled="true" aria-describedby="cart-note">
            {actionLabel(value)}
          </Button>
          <p id="cart-note" className="mt-1 text-13 text-ink-3">
            The cart is not built yet.
          </p>
        </div>
      </div>
    </>
  );
}
