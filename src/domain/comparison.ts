import { priceIn, variantLabel, type Product, type Variant } from "./catalog";
import { formatPrice, type Currency } from "./money";

export const MAX_COMPARED = 4;

export interface Comparable {
  readonly product: Product;
  readonly variant: Variant;
}

export interface Selection {
  readonly items: readonly Comparable[];
  /** What was asked for and could not be shown. */
  readonly unknown: number;
  readonly otherCategory: number;
  readonly overLimit: number;
}

/**
 * Turns SKUs from a URL into at most `MAX_COMPARED` products of one category,
 * that of the first known SKU. A second version of a product already chosen is ignored.
 */
export function selectForComparison(
  skus: readonly string[],
  catalog: readonly { readonly product: Product; readonly variants: readonly Variant[] }[],
): Selection {
  const bySku = new Map<string, Comparable>(
    catalog.flatMap(({ product, variants }) => variants.map((variant) => [variant.sku, { product, variant }] as const)),
  );
  const items: Comparable[] = [];
  let unknown = 0;
  let otherCategory = 0;
  let overLimit = 0;

  for (const id of new Set(skus)) {
    const found = bySku.get(id);
    if (!found) unknown += 1;
    else if (items.some((item) => item.product.id === found.product.id)) continue;
    else if (items[0] && items[0].product.category !== found.product.category) otherCategory += 1;
    else if (items.length === MAX_COMPARED) overLimit += 1;
    else items.push(found);
  }
  return { items, unknown, otherCategory, overLimit };
}

export interface ComparisonRow {
  readonly label: string;
  readonly values: readonly string[];
  readonly differs: boolean;
}

const MISSING = "Not listed";

/** Price, version, weight, then every spec any of the items has. */
export function comparisonRows(items: readonly Comparable[], currency: Currency): ComparisonRow[] {
  const row = (label: string, values: readonly string[]): ComparisonRow => ({
    label,
    values,
    differs: values.some((value) => value !== values[0]),
  });
  const specLabels = new Set(items.flatMap(({ product }) => product.specs.map((spec) => spec.label)));
  // The weight of the chosen version replaces the product's nominal one.
  specLabels.delete("Weight");

  return [
    row(
      "Price",
      items.map(({ variant }) => formatPrice(priceIn(variant, currency))),
    ),
    row(
      "Version",
      items.map(({ variant }) => variantLabel(variant.options)),
    ),
    row(
      "Weight",
      items.map(({ variant }) => `${variant.weightGrams.toLocaleString("en-US")} g`),
    ),
    ...[...specLabels].map((label) =>
      row(
        label,
        items.map(({ product }) => product.specs.find((spec) => spec.label === label)?.value ?? MISSING),
      ),
    ),
  ];
}
