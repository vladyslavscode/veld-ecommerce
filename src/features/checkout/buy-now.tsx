import type { Availability } from "@/domain/availability";
import { Button } from "@/ui/button";

/** Straight to checkout with this one item; the main cart is left as it is. */
export function BuyNow({ sku, availability }: { sku: string; availability: Availability | undefined }) {
  const status = availability?.status;
  // Nothing to buy. Unknown stock does not block: the server decides.
  if (status === "sold_out" || status === "reserved_out" || status === "drop_upcoming") return null;

  return (
    <form method="post" action="/api/checkout/buy-now" className="mt-2 flex flex-col">
      <input type="hidden" name="sku" value={sku} />
      <Button variant="secondary" type="submit">
        Buy now
      </Button>
    </form>
  );
}
