"use client";

import { ErrorState } from "@/ui/error-state";

export default function CheckoutError({ reset }: { reset: () => void }) {
  return (
    <ErrorState
      as="h1"
      title="This page did not load"
      message="Nothing was charged. Your cart is saved."
      onRetry={reset}
    />
  );
}
