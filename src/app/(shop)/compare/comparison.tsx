import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { REGION_COOKIE, REGION_LABELS } from "@/config/regions";
import { parseRegion } from "@/contracts/region";
import { describeAvailability, type Availability } from "@/domain/availability";
import { renderPath, type Sku } from "@/domain/catalog";
import { comparisonRows, MAX_COMPARED, selectForComparison, type Selection } from "@/domain/comparison";
import { REGION_CURRENCY } from "@/domain/tax";
import { CATEGORIES } from "@/features/catalog/categories";
import { CompareTable } from "@/features/compare/table";
import { compareHref, loadCompareState, type CompareState } from "@/features/compare/url-state";
import type { CatalogEntry } from "@/server/repositories/catalog";
import { getAvailability, getCatalog } from "@/server/services/catalog";
import { buttonStyles } from "@/ui/button";
import { Notice } from "@/ui/notice";
import { Skeleton } from "@/ui/skeleton";
import { Status } from "@/ui/status";

type Stock = Promise<Map<Sku, Availability> | null>;

const linkStyles = "inline-flex min-h-11 items-center text-15 text-link underline underline-offset-4";

async function LiveStatus({ sku, stock }: { sku: Sku; stock: Stock }) {
  const value = (await stock)?.get(sku);
  return value ? <Status {...describeAvailability(value)} /> : <Status tone="neutral" label="Availability unknown" />;
}

async function StockNotice({ stock }: { stock: Stock }) {
  if (await stock) return null;
  return (
    <div className="mb-4">
      <Notice tone="warn" title="Stock levels did not load">
        Prices and specifications are current. Reload to check again.
      </Notice>
    </div>
  );
}

const count = (value: number) => `${value} ${value === 1 ? "item" : "items"}`;

function skipped({ unknown, otherCategory, overLimit }: Selection): string[] {
  return [
    ...(unknown > 0 ? [`${count(unknown)} in this link no longer exist.`] : []),
    ...(otherCategory > 0 ? [`${count(otherCategory)} from another category left out.`] : []),
    ...(overLimit > 0 ? [`${count(overLimit)} over the limit of ${MAX_COMPARED} left out.`] : []),
  ];
}

/** Links that add a product: by category until the first one settles it. */
function Picker({ catalog, selection, state }: { catalog: CatalogEntry[]; selection: Selection; state: CompareState }) {
  const chosen = selection.items.map((item) => item.variant.sku as string);
  const [first] = selection.items;
  const groups = CATEGORIES.filter((item) => !first || item.category === first.product.category).map((item) => ({
    ...item,
    entries: catalog.filter(
      (entry) =>
        entry.product.category === item.category &&
        !selection.items.some((picked) => picked.product.id === entry.product.id),
    ),
  }));

  return (
    <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-5">
      {groups.map((group) =>
        group.entries.length === 0 ? null : (
          <section key={group.category} aria-labelledby={`add-${group.category}`}>
            <h3 id={`add-${group.category}`} className="text-17 font-medium">
              {group.label}
            </h3>
            <ul>
              {group.entries.map((entry) => (
                <li key={entry.product.slug}>
                  <Link
                    href={compareHref({ ...state, sku: [...chosen, ...entry.variants.slice(0, 1).map((v) => v.sku)] })}
                    className={linkStyles}
                    scroll={false}
                  >
                    {entry.product.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}

export async function Comparison({ searchParams }: Pick<PageProps<"/compare">, "searchParams">) {
  const state = loadCompareState(await searchParams);
  const region = parseRegion((await cookies()).get(REGION_COOKIE)?.value);
  const currency = REGION_CURRENCY[region];
  const catalog = await getCatalog({});
  // A hand-written URL cannot ask for more than a screenful of work.
  const selection = selectForComparison(state.sku.slice(0, 12), catalog);
  const { items } = selection;
  const chosen = items.map((item) => item.variant.sku);
  const notes = skipped(selection);
  const notice = notes.length > 0 && (
    <div className="mb-4">
      <Notice tone="warn" title="Not everything in this link is shown">
        {notes.join(" ")}
      </Notice>
    </div>
  );

  if (items.length === 0) {
    return (
      <>
        {notice}
        <h2 className="type-display text-28">Nothing to compare yet</h2>
        <p className="mt-2 mb-6 text-ink-2">Pick a first product. The others come from its category.</p>
        <Picker catalog={catalog} selection={selection} state={state} />
      </>
    );
  }

  await connection();
  const stock = getAvailability(chosen, new Date());
  const comparable = items.length > 1;
  const differencesOnly = comparable && state.diff !== null;
  const all = comparisonRows(items, currency);
  const rows = differencesOnly ? all.filter((row) => row.differs) : all;

  return (
    <>
      {notice}
      <Suspense fallback={null}>
        <StockNotice stock={stock} />
      </Suspense>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {comparable ? (
          <Link
            href={compareHref({ sku: chosen, diff: differencesOnly ? null : "1" })}
            className={buttonStyles("secondary")}
            scroll={false}
          >
            {differencesOnly ? "Show all specifications" : "Differences only"}
          </Link>
        ) : (
          <p className="text-15 text-ink-2">Add a second product to see the differences.</p>
        )}
        <Link href="/compare" className={linkStyles}>
          Start over
        </Link>
      </div>
      <p role="status" className="type-spec mb-2 text-15 text-ink-2">
        {items.length} of {MAX_COMPARED}. Prices in {currency}. {REGION_LABELS[region].note}
        {differencesOnly && ` Showing ${rows.length} rows that differ.`}
      </p>
      <CompareTable
        rows={rows}
        columns={items.map(({ product, variant }, index) => ({
          key: variant.sku,
          header: (
            <>
              <div className="relative aspect-[4/3] bg-sunken">
                <Image
                  src={renderPath(product.slug, variant.options)}
                  // The name below says what this is.
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 320px, 176px"
                  className="object-cover"
                  {...(index === 0 && { loading: "eager", fetchPriority: "high" })}
                />
              </div>
              <Link href={`/product/${product.slug}?sku=${variant.sku}`} className="mt-2 block min-h-11 font-medium underline">
                {product.name}
              </Link>
              <div className="min-h-12">
                <Suspense fallback={<Skeleton className="h-6 w-24" />}>
                  <LiveStatus sku={variant.sku} stock={stock} />
                </Suspense>
              </div>
              <Link
                href={compareHref({ ...state, sku: chosen.filter((id) => id !== variant.sku) })}
                className={linkStyles}
                scroll={false}
              >
                Remove<span className="sr-only"> {product.name}</span>
              </Link>
            </>
          ),
        }))}
      />
      <section aria-labelledby="add" className="mt-12">
        <h2 id="add" className="type-display text-28">
          Add a product
        </h2>
        <div className="mt-4">
          {items.length < MAX_COMPARED ? (
            <Picker catalog={catalog} selection={selection} state={state} />
          ) : (
            <p className="text-ink-2">{MAX_COMPARED} products is the limit. Remove one to add another.</p>
          )}
        </div>
      </section>
    </>
  );
}
