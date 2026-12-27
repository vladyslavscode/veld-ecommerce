"use client";

import { Button } from "@/ui/button";

import { openCart } from "./channel";
import { errorMessage, newChange, useCartChange } from "./client";

export function AddBuild({ parts, blocked }: { parts: readonly string[]; blocked: string | null }) {
  const change = useCartChange();
  const disabled = blocked !== null || change.isPending;

  return (
    <>
      <Button
        aria-disabled={disabled || undefined}
        aria-describedby="build-note"
        onClick={() => {
          if (disabled) return;
          change.mutate(newChange({ type: "addBuild", parts: [...parts] }), { onSuccess: openCart });
        }}
      >
        {change.isPending ? "Adding" : "Add build to cart"}
      </Button>
      {/* The alert region exists before the message, so it is announced. */}
      <div role="alert">
        {change.isError && <p className="mt-1 max-w-64 text-13 text-danger">{errorMessage(change.error)}</p>}
      </div>
      <p id="build-note" className="mt-1 max-w-64 text-13 text-ink-3">
        {blocked ?? "Adding does not reserve stock."}
      </p>
    </>
  );
}
