import { cookies } from "next/headers";
import { connection } from "next/server";

import { REGION_COOKIE, REGION_LABELS } from "@/config/regions";
import { parseRegion } from "@/contracts/region";
import { describeAvailability, type Availability } from "@/domain/availability";
import { REQUIRED_SLOTS } from "@/domain/build";
import { renderName, renderPath, variantLabel, type Category } from "@/domain/catalog";
import { checkBuild, isBlocked, type BuildPart } from "@/domain/compatibility";
import { formatPrice, subtract } from "@/domain/money";
import { REGION_CURRENCY } from "@/domain/tax";
import { AddBuild } from "@/features/cart/add-build";
import { Picker, type Slot } from "@/features/configurator/picker";
import { PendingRegion } from "@/features/configurator/providers";
import { Stage } from "@/features/configurator/stage";
import { DEFAULT_BUILD, loadBuildState } from "@/features/configurator/url-state";
import { getAvailability, getCatalog } from "@/server/services/catalog";
import { quoteBuild } from "@/server/services/configurator";
import { EmptyState } from "@/ui/empty-state";
import { ContentReady } from "@/ui/first-paint";
import { Notice } from "@/ui/notice";
import { Status } from "@/ui/status";

import { findPart, inCategory, productOptions, variantOptions } from "./build-options";

const LEGENDS = { body: "Body", lens: "Lens", back: "Film back", finder: "Viewfinder" } as const;
const CATEGORY = { body: "body", lens: "lens", back: "back", finder: "viewfinder" } as const satisfies Record<
  Exclude<Slot, "extra">,
  Category
>;

const BUYABLE: readonly Availability["status"][] = ["in_stock", "low_stock", "preorder", "drop_live"];

export async function Configurator({ searchParams }: Pick<PageProps<"/configure">, "searchParams">) {
  const state = loadBuildState(await searchParams);
  const region = parseRegion((await cookies()).get(REGION_COOKIE)?.value);
  const currency = REGION_CURRENCY[region];
  const catalog = await getCatalog({});

  // Anything the URL does not name, or names wrongly, falls back to the default.
  const required = REQUIRED_SLOTS.map(
    (slot) =>
      findPart(catalog, slot, state[slot]) ??
      findPart(catalog, slot, DEFAULT_BUILD[slot]) ??
      findPart(catalog, slot, inCategory(catalog, slot)[0]?.variants[0]?.sku ?? null),
  );
  const [body, lens, back] = required;
  if (!body || !lens || !back || body.product.category !== "body") {
    return (
      <EmptyState title="Nothing to configure">The catalog has no complete camera right now.</EmptyState>
    );
  }
  const finder = findPart(catalog, "viewfinder", state.finder);
  const extras = inCategory(catalog, "accessory").flatMap((entry) => {
    const variant = entry.variants.find((item) => state.extra.includes(item.sku));
    return variant ? [{ product: entry.product, variant }] : [];
  });
  const parts: BuildPart[] = [body, lens, back, ...(finder ? [finder] : []), ...extras];
  const skus = parts.map((part) => part.variant.sku);

  await connection();
  const now = new Date();
  const [stock, price] = await Promise.all([getAvailability(skus, now), quoteBuild(parts, region, now)]);

  const issues = checkBuild(parts);
  const unsold = parts.find((part) => {
    const value = stock?.get(part.variant.sku);
    return value && !BUYABLE.includes(value.status);
  });
  const blocked = isBlocked(issues)
    ? "Change the parts that do not fit to add this build."
    : unsold
      ? `${unsold.product.name} cannot be bought right now.`
      : null;

  const chosen = { body, lens, back, finder };
  const total = formatPrice(subtract(price.subtotal, price.buildDiscount));

  return (
    <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-12">
      <div className="lg:sticky lg:top-6 lg:col-span-7">
        <Stage
          image={renderPath(body.product.slug, body.variant.options)}
          alt={`${body.product.name}, ${variantLabel(body.variant.options).toLowerCase()}`}
          parts={{
            body: renderName(body.product.slug, body.variant.options),
            lens: renderName(lens.product.slug, lens.variant.options),
            back: renderName(back.product.slug, back.variant.options),
            finder: finder ? renderName(finder.product.slug, finder.variant.options) : undefined,
            field: body.product.compatibility.mount === "V2",
          }}
        />
      </div>

      <div className="flex flex-col gap-8 lg:col-span-5">
        {(["body", "lens", "back", "finder"] as const).map((slot) => {
          const part = chosen[slot];
          const entries = inCategory(catalog, CATEGORY[slot]);
          const current = part && entries.find((entry) => entry.product.id === part.product.id);
          const options = productOptions(entries, part, parts, currency);
          return (
            <div key={slot} className="flex flex-col gap-3">
              <Picker
                slot={slot}
                legend={LEGENDS[slot]}
                name={slot}
                selected={part?.variant.sku ?? ""}
                options={slot === "finder" ? [{ value: "", label: "No viewfinder" }, ...options] : options}
              />
              {part && current && current.variants.length > 1 && (
                <Picker
                  slot={slot}
                  legend={`${part.product.name} version`}
                  name={`${slot}-version`}
                  selected={part.variant.sku}
                  options={variantOptions(current.variants, currency)}
                />
              )}
            </div>
          );
        })}

        <details open={extras.length > 0 || undefined}>
          <summary className="min-h-11 cursor-pointer py-2 text-15 font-medium">
            Accessories{extras.length > 0 && ` (${extras.length} chosen)`}
          </summary>
          <div className="mt-2 flex flex-col gap-6">
            {inCategory(catalog, "accessory").map(({ product, variants }) => (
              <Picker
                key={product.id}
                slot="extra"
                legend={product.name}
                name={`extra-${product.slug}`}
                selected={extras.find((extra) => extra.product.id === product.id)?.variant.sku ?? ""}
                options={[{ value: "", label: "None" }, ...variantOptions(variants, currency)]}
              />
            ))}
          </div>
        </details>

        <PendingRegion>
          <section aria-labelledby="summary">
            <h2 id="summary" className="type-display text-28">
              Your build
            </h2>
            <ul className="mt-3 border-t border-line">
              {parts.map((part) => {
                const value = stock?.get(part.variant.sku);
                return (
                  <li key={part.variant.sku} className="border-b border-line py-3">
                    <p className="text-15 font-medium">{part.product.name}</p>
                    <p className="text-13 text-ink-3">{variantLabel(part.variant.options)}</p>
                    {value && <Status {...describeAvailability(value)} />}
                  </li>
                );
              })}
            </ul>

            <div role="status" className="mt-4 flex flex-col gap-2">
              {issues.map((issue) => (
                <Notice
                  key={`${issue.code}:${issue.parts.join()}`}
                  tone={issue.severity === "block" ? "danger" : "warn"}
                  title={issue.reason}
                >
                  {issue.fix}
                </Notice>
              ))}
              {!stock && <Notice tone="warn" title="Stock could not be read. It is checked again when you add." />}
              <dl className="type-spec grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                <dt className="text-ink-3">Parts</dt>
                <dd className="text-right">{formatPrice(price.subtotal)}</dd>
                {price.buildDiscount.amount > 0 && (
                  <>
                    <dt className="text-ink-3">Complete build, 5% off</dt>
                    <dd className="text-right">−{formatPrice(price.buildDiscount)}</dd>
                  </>
                )}
                <dt className="text-21">Build price</dt>
                <dd className="text-right text-21">{total}</dd>
              </dl>
              <p className="text-13 text-ink-3">{REGION_LABELS[region].note}</p>
            </div>
          </section>

          <div
            data-buy-bar
            className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between gap-4 border-t border-line bg-surface px-4 py-3 lg:static lg:mt-4 lg:flex-col lg:items-stretch lg:border-0 lg:bg-transparent lg:p-0"
          >
            <p className="type-spec text-21 lg:sr-only">{total}</p>
            <div className="flex flex-col">
              <AddBuild key={skus.join()} parts={skus} blocked={blocked} />
            </div>
          </div>
        </PendingRegion>
      </div>
      <ContentReady />
    </div>
  );
}
