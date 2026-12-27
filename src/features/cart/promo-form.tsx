"use client";

import { useState } from "react";

import type { CartView } from "@/contracts/cart";
import { Button } from "@/ui/button";
import { TextField } from "@/ui/text-field";

type Promo = CartView["promo"];
type Reason = Extract<Promo, { status: "rejected" }>["reason"];

const REASONS: Record<Reason, string> = {
  not_started: "It is not active yet.",
  expired: "It has expired.",
  region: "It is not offered in your region.",
  no_eligible_items: "Nothing in the cart qualifies for it.",
  minimum: "The cart is below its minimum.",
};

export function PromoForm({
  promo,
  error,
  onApply,
  onRemove,
}: {
  promo: Promo;
  error: string | undefined;
  onApply: (code: string) => void;
  onRemove: () => void;
}) {
  const [code, setCode] = useState("");

  if (promo.status !== "none") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-15">
          <span className="font-medium">{promo.code}</span>{" "}
          {promo.status === "applied" ? (
            <span className="text-ok">applied</span>
          ) : (
            <span className="text-warn">not applied. {REASONS[promo.reason]}</span>
          )}
        </p>
        <Button variant="quiet" aria-label={`Remove code ${promo.code}`} onClick={onRemove}>
          Remove
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex items-start gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        // Changes are queued, so one still on its way does not block this.
        if (code.trim()) onApply(code.trim());
      }}
    >
      <TextField
        label="Promo code"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        maxLength={40}
        autoComplete="off"
        autoCapitalize="characters"
        error={error}
        className="min-w-0 flex-1"
      />
      {/* Level with the input, below its label. */}
      <Button variant="secondary" type="submit" className="mt-[1.7rem]">
        Apply
      </Button>
    </form>
  );
}
