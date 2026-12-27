"use client";

import type { Availability } from "@/domain/availability";
import { Button } from "@/ui/button";

import { openCart } from "./channel";
import { errorMessage, newChange, useCartChange } from "./client";

function labelFor(value: Availability | undefined): { label: string; blocked: boolean } {
  switch (value?.status) {
    case "preorder":
      return { label: "Preorder", blocked: false };
    case "sold_out":
      return { label: "Sold out", blocked: true };
    case "reserved_out":
      return { label: "Held in checkouts", blocked: true };
    case "drop_upcoming":
      return { label: "Not on sale yet", blocked: true };
    default:
      // Unknown stock does not block: the server decides.
      return { label: "Add to cart", blocked: false };
  }
}

export function AddToCart({ sku, availability }: { sku: string; availability: Availability | undefined }) {
  const change = useCartChange();
  const { label, blocked } = labelFor(availability);
  const disabled = blocked || change.isPending;

  return (
    <>
      <Button
        aria-disabled={disabled || undefined}
        aria-describedby="cart-note"
        onClick={() => {
          if (disabled) return;
          change.mutate(newChange({ type: "add", sku, qty: 1 }), { onSuccess: openCart });
        }}
      >
        {change.isPending ? "Adding" : label}
      </Button>
      {/* The alert region exists before the message, so it is announced. */}
      <div role="alert">
        {change.isError && <p className="mt-1 max-w-64 text-13 text-danger">{errorMessage(change.error)}</p>}
      </div>
      <p id="cart-note" className="mt-1 text-13 text-ink-3">
        Adding does not reserve stock.
      </p>
    </>
  );
}
