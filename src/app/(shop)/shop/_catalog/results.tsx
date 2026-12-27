import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { bestAvailability, isAvailableNow, type Availability } from "@/domain/availability";
import type { Category, Sku } from "@/domain/catalog";
import type { Currency } from "@/domain/money";
import { CardStatus, cellStyle, GRID, ProductCard } from "@/features/catalog/product-card";
import { Announce } from "@/features/catalog/providers";
import { catalogHref, EMPTY_FILTERS, hasFilters, type CatalogState } from "@/features/catalog/url-state";
import type { CatalogEntry } from "@/server/repositories/catalog";
import { getAvailability, getCatalog } from "@/server/services/catalog";
import { cx } from "@/lib/cx";
import { buttonStyles } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { ContentReady } from "@/ui/first-paint";
import { Notice } from "@/ui/notice";
import { Skeleton } from "@/ui/skeleton";

type Stock = Map<Sku, Availability> | null;

interface Context {
  readonly category: Category | undefined;
  readonly currency: Currency;
}

const find = (state: CatalogState, { category, currency }: Context) =>
  getCatalog({
    ...(category && { category }),
    search: state.q.trim(),
    mounts: state.mount,
    formats: state.format,
    sort: state.sort,
    currency,
  });

const statesOf = (entry: CatalogEntry, stock: Stock): Availability[] =>
  entry.variants.flatMap((variant) => stock?.get(variant.sku) ?? []);

/** Without stock data the in-stock filter cannot be honoured, so it is skipped. */
const onlyAvailable = (entries: CatalogEntry[], state: CatalogState, stock: Stock) =>
  state.stock && stock ? entries.filter((entry) => statesOf(entry, stock).some(isAvailableNow)) : entries;

const countLabel = (count: number) => `${count} ${count === 1 ? "product" : "products"}`;

function dropNote(entry: CatalogEntry, stock: Stock): string | undefined {
  for (const variant of entry.variants) {
    const status = stock?.get(variant.sku)?.status;
    const name = variant.options.finish ?? "Limited";
    if (status === "drop_live") return `${name} drop is open`;
    if (status === "drop_upcoming") return `${name} drop soon`;
  }
  return undefined;
}

async function LiveStatus({ entry, stock }: { entry: CatalogEntry; stock: Promise<Stock> }) {
  const known = await stock;
  return <CardStatus value={bestAvailability(statesOf(entry, known))} drop={dropNote(entry, known)} />;
}

async function StockNotice({ stock, filtered }: { stock: Promise<Stock>; filtered: boolean }) {
  if (await stock) return null;
  return (
    <div className="mb-4">
      <Notice tone="warn" title="Stock levels did not load">
        Prices and specifications are current.{filtered && " The in-stock filter is not applied."} Reload to check again.
      </Notice>
    </div>
  );
}

/** One way out per active filter, with what it would bring back. */
async function NoMatches({ state, context, stock }: { state: CatalogState; context: Context; stock: Stock }) {
  const active = [
    { label: `search “${state.q.trim()}”`, on: state.q.trim() !== "", without: { ...state, q: "" } },
    { label: `mount ${state.mount.join(", ")}`, on: state.mount.length > 0, without: { ...state, mount: [] } },
    { label: `format ${state.format.join(", ")}`, on: state.format.length > 0, without: { ...state, format: [] } },
    { label: "“In stock”", on: state.stock !== null, without: { ...state, stock: null } },
  ].filter((filter) => filter.on);

  const options = await Promise.all(
    active.map(async (filter) => ({
      ...filter,
      count: onlyAvailable(await find(filter.without, context), filter.without, stock).length,
    })),
  );
  const useful = options.filter((option) => option.count > 0);

  return (
    <EmptyState
      title="No products match"
      action={
        <>
          {useful.map((option) => (
            <Link key={option.label} href={catalogHref(option.without, context.category)} className={buttonStyles("secondary")} scroll={false}>
              Remove {option.label} ({countLabel(option.count)})
            </Link>
          ))}
          <Link href={catalogHref({ ...state, ...EMPTY_FILTERS }, context.category)} className={buttonStyles("quiet")} scroll={false}>
            Clear all filters
          </Link>
        </>
      }
    >
      {useful.length > 0
        ? "Nothing fits every filter at once. Remove one of them."
        : "No single filter is the cause. Clear them and start again."}
    </EmptyState>
  );
}

export async function Results({
  state,
  category,
  currency,
  priceNote,
}: {
  state: CatalogState;
  category: Category | undefined;
  currency: Currency;
  priceNote: string;
}) {
  const context = { category, currency };
  // Stock is read for the whole catalog: the empty state counts other filters too.
  const [matches, everything] = await Promise.all([find(state, context), getCatalog({})]);
  // Stock depends on the clock, so it is read for a request, never ahead of one.
  await connection();
  const stock = getAvailability(
    everything.flatMap((entry) => entry.variants.map((variant) => variant.sku)),
    new Date(),
  );
  const entries = state.stock ? onlyAvailable(matches, state, await stock) : matches;

  return (
    <>
      <Announce message={countLabel(entries.length)} />
      <Suspense fallback={null}>
        <StockNotice stock={stock} filtered={state.stock !== null} />
      </Suspense>
      <p className="type-spec text-15 text-ink-2">
        {countLabel(entries.length)} · Prices in {currency}.{" "}
        {/* A line of its own on narrow screens: as one sentence it wrapped before
            the font had loaded, then shrank and moved the grid. */}
        <span className="block sm:inline">{priceNote}</span>
      </p>
      {entries.length > 0 ? (
        <ul className={cx("mt-4", GRID)}>
          {entries.map((entry, index) => (
            <li key={entry.product.slug} className={cellStyle(entry.product.category)}>
              <ProductCard
                product={entry.product}
                variants={entry.variants}
                currency={currency}
                eager={index === 0}
                status={
                  <Suspense fallback={<Skeleton className="h-6 w-24" />}>
                    <LiveStatus entry={entry} stock={stock} />
                  </Suspense>
                }
              />
            </li>
          ))}
        </ul>
      ) : hasFilters(state) ? (
        <NoMatches state={state} context={context} stock={await stock} />
      ) : (
        <EmptyState title="Nothing here yet">This category has no products at the moment.</EmptyState>
      )}
      <ContentReady />
    </>
  );
}
