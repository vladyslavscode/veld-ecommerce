import Link from "next/link";

import { priceIn, variantLabel, type Variant } from "@/domain/catalog";
import { formatPrice, type Currency } from "@/domain/money";

/** Links, so the chosen version is in the URL and the page needs no script for it. */
export function VariantPicker({
  slug,
  variants,
  selected,
  currency,
}: {
  slug: string;
  variants: readonly Variant[];
  selected: Variant;
  currency: Currency;
}) {
  const legend = variants.every((variant) => !variant.options.bundle) ? "Finish" : "Version";

  if (variants.length === 1) {
    return (
      <p className="text-15">
        <span className="text-ink-3">{legend}: </span>
        {variantLabel(selected.options)}
      </p>
    );
  }

  const priced = variants.some((variant) => variant.prices[currency] !== selected.prices[currency]);

  return (
    <nav aria-label={legend}>
      <p className="text-15 font-medium">{legend}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {variants.map((variant) => (
          <li key={variant.sku}>
            <Link
              href={`/product/${slug}?sku=${variant.sku}`}
              replace
              scroll={false}
              aria-current={variant.sku === selected.sku ? "true" : undefined}
              className="flex min-h-11 flex-col justify-center rounded-control border border-control bg-surface px-3 py-1 text-15 hover:border-ink aria-[current=true]:border-ink aria-[current=true]:shadow-[inset_0_-3px_0_var(--color-filter)]"
            >
              {variantLabel(variant.options)}
              {priced && <span className="type-spec text-13 text-ink-3">{formatPrice(priceIn(variant, currency))}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
