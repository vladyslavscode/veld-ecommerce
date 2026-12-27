"use client";

import { ErrorState } from "@/ui/error-state";

export default function ShopError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <ErrorState
      as="h1"
      title="This page did not load"
      message="Something failed on our side. Your choices are kept; try loading the page again."
      onRetry={retry}
    />
  );
}
