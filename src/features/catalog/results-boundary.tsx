"use client";

import { catchError, type ErrorInfo } from "next/error";

import { ErrorState } from "@/ui/error-state";

/** Keeps the search and filters usable when the results fail. */
function ResultsError(_props: object, { retry }: ErrorInfo) {
  return (
    <ErrorState
      title="The catalog did not load"
      message="Something failed on our side. Your search and filters are kept; try again."
      onRetry={retry}
    />
  );
}

export const ResultsBoundary = catchError(ResultsError);
