"use client";

import { NuqsAdapter } from "nuqs/adapters/next/app";
import { createContext, useContext, useEffect, useState, useTransition, type ReactNode, type TransitionStartFunction } from "react";

import { catalogParsers } from "./url-state";

interface Catalog {
  readonly pending: boolean;
  readonly startTransition: TransitionStartFunction;
  readonly announce: (message: string) => void;
}

const CatalogContext = createContext<Catalog | null>(null);

export function useCatalog(): Catalog {
  const value = useContext(CatalogContext);
  if (!value) throw new Error("useCatalog needs CatalogProviders above it.");
  return value;
}

const ORDER = Object.keys(catalogParsers);

/** Writes parameters in one fixed order, whatever order they were chosen in. */
function sortParams(params: URLSearchParams): URLSearchParams {
  const rank = (key: string) => (ORDER.indexOf(key) + 1 || ORDER.length + 1);
  return new URLSearchParams([...params].sort(([a], [b]) => rank(a) - rank(b)));
}

/** Also holds the live region: it must outlive the results it describes. */
export function CatalogProviders({ children }: { children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  return (
    <NuqsAdapter processUrlSearchParams={sortParams}>
      <CatalogContext value={{ pending, startTransition, announce: setMessage }}>
        {children}
        <p role="status" className="sr-only" data-testid="result-count">
          {message}
        </p>
      </CatalogContext>
    </NuqsAdapter>
  );
}

export function Announce({ message }: { message: string }) {
  const { announce } = useCatalog();
  useEffect(() => announce(message), [announce, message]);
  return null;
}

export function ResultsRegion({ children }: { children: ReactNode }) {
  const { pending } = useCatalog();
  return (
    <div aria-busy={pending} className="transition-opacity duration-(--duration-panel) aria-busy:opacity-60">
      {children}
    </div>
  );
}
