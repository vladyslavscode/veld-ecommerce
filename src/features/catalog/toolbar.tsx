"use client";

import { debounce, useQueryStates } from "nuqs";
import { useState, type ReactNode } from "react";

import type { Category } from "@/domain/catalog";
import { cx } from "@/lib/cx";
import { Button, buttonStyles } from "@/ui/button";

import { useCatalog } from "./providers";
import { applies, catalogParsers, EMPTY_FILTERS, FORMATS, hasFilters, MAX_QUERY_LENGTH, MOUNTS, SORTS } from "./url-state";

const SEARCH_DEBOUNCE_MS = 200;

function Chip({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="type-spec flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-control bg-surface px-3 text-15 has-checked:border-ink has-checked:shadow-[inset_0_-3px_0_var(--color-filter)]">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="size-4 accent-ink" />
      {children}
    </label>
  );
}

function Group<T extends string>({
  legend,
  values,
  selected,
  onChange,
}: {
  legend: string;
  values: readonly T[];
  selected: readonly T[];
  onChange: (next: T[]) => void;
}) {
  return (
    <fieldset className="flex flex-wrap items-center gap-2">
      <legend className="float-left mr-1 py-2.5 text-15 text-ink-3">{legend}</legend>
      {values.map((value) => (
        <Chip
          key={value}
          checked={selected.includes(value)}
          onChange={(on) => onChange(values.filter((item) => (item === value ? on : selected.includes(item))))}
        >
          {value}
        </Chip>
      ))}
    </fieldset>
  );
}

export function Toolbar({ category }: { category?: Category | undefined }) {
  const { startTransition } = useCatalog();
  // `shallow: false` asks the server for the results; the router drops a response
  // that a newer URL has overtaken.
  const [state, setState] = useQueryStates(catalogParsers, {
    shallow: false,
    scroll: false,
    history: "push",
    startTransition,
  });
  const field = "min-h-11 rounded-control border border-control bg-surface px-3 text-17";
  // Narrow screens keep the filters behind a button, so products start higher.
  const [open, setOpen] = useState(false);
  const active =
    (applies("mount", category) ? state.mount.length : 0) +
    (applies("format", category) ? state.format.length : 0) +
    (state.stock === "in" ? 1 : 0);

  return (
    <div className="flex flex-col gap-2 sm:gap-4">
      <div className="flex flex-wrap items-end gap-2 sm:gap-3">
        <form role="search" className="w-full sm:w-auto sm:min-w-48 sm:max-w-md sm:flex-1" onSubmit={(event) => event.preventDefault()}>
          <label htmlFor="catalog-search" className="block text-15 font-medium">
            Search the catalog
          </label>
          <input
            id="catalog-search"
            type="search"
            name="q"
            autoComplete="off"
            maxLength={MAX_QUERY_LENGTH}
            value={state.q}
            onChange={(event) =>
              void setState(
                { q: event.target.value || null },
                // One history entry per search, not one per letter.
                { history: "replace", limitUrlUpdates: debounce(SEARCH_DEBOUNCE_MS) },
              )
            }
            className={`mt-1 w-full ${field}`}
          />
        </form>
        <label className="flex flex-1 items-center gap-2 text-15 font-medium sm:block sm:flex-none">
          <span className="shrink-0 sm:block">Sort by</span>
          <select
            value={state.sort}
            onChange={(event) => void setState({ sort: catalogParsers.sort.parse(event.target.value) })}
            className={`min-w-0 flex-1 sm:mt-1 ${field}`}
          >
            {SORTS.map((sort) => (
              <option key={sort.value} value={sort.value}>
                {sort.label}
              </option>
            ))}
          </select>
        </label>
        <Button
          variant="secondary"
          className="sm:hidden"
          aria-expanded={open}
          aria-controls="catalog-filters"
          onClick={() => setOpen(!open)}
        >
          Filters{active > 0 && ` (${active})`}
        </Button>
      </div>

      <div id="catalog-filters" className={cx("flex-wrap items-center gap-x-6 gap-y-2 sm:flex", open ? "flex" : "hidden")}>
        {applies("mount", category) && (
          <Group legend="Mount" values={MOUNTS} selected={state.mount} onChange={(mount) => void setState({ mount })} />
        )}
        {applies("format", category) && (
          <Group legend="Format" values={FORMATS} selected={state.format} onChange={(format) => void setState({ format })} />
        )}
        <Chip checked={state.stock === "in"} onChange={(on) => void setState({ stock: on ? "in" : null })}>
          In stock
        </Chip>
        {hasFilters(state) && (
          <button type="button" className={buttonStyles("quiet")} onClick={() => void setState(EMPTY_FILTERS)}>
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
