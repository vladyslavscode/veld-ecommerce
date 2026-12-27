"use client";

import { NuqsAdapter } from "nuqs/adapters/next/app";
import { createContext, useContext, useTransition, type ReactNode, type TransitionStartFunction } from "react";

import { sortParams } from "@/lib/sort-params";

import { buildParsers } from "./url-state";

interface Configurator {
  readonly pending: boolean;
  readonly startTransition: TransitionStartFunction;
}

const ConfiguratorContext = createContext<Configurator | null>(null);

export function useConfigurator(): Configurator {
  const value = useContext(ConfiguratorContext);
  if (!value) throw new Error("useConfigurator needs ConfiguratorProviders above it.");
  return value;
}

const processParams = sortParams(Object.keys(buildParsers));

export function ConfiguratorProviders({ children }: { children: ReactNode }) {
  const [pending, startTransition] = useTransition();
  return (
    <NuqsAdapter processUrlSearchParams={processParams}>
      <ConfiguratorContext value={{ pending, startTransition }}>{children}</ConfiguratorContext>
    </NuqsAdapter>
  );
}

/** Holds back what was priced for the previous choice while the next one loads. */
export function PendingRegion({ children }: { children: ReactNode }) {
  const { pending } = useConfigurator();
  return (
    <div
      inert={pending}
      aria-busy={pending}
      className="transition-opacity duration-(--duration-panel) aria-busy:opacity-60"
    >
      {children}
    </div>
  );
}
