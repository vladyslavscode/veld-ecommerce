import { candidateIssues } from "@/domain/build";
import { priceIn, variantLabel, type Category, type Variant } from "@/domain/catalog";
import type { BuildPart } from "@/domain/compatibility";
import { formatPrice, type Currency } from "@/domain/money";
import type { CatalogEntry } from "@/server/repositories/catalog";
import type { RadioOption } from "@/ui/radio-group";

export const inCategory = (catalog: readonly CatalogEntry[], category: Category): CatalogEntry[] =>
  catalog.filter((entry) => entry.product.category === category);

export function findPart(catalog: readonly CatalogEntry[], category: Category, id: string | null): BuildPart | null {
  for (const { product, variants } of inCategory(catalog, category)) {
    const variant = variants.find((item) => item.sku === id);
    if (variant) return { product, variant };
  }
  return null;
}

/** What one radio says about choosing this product. */
function describe(part: BuildPart, selected: readonly BuildPart[], chosen: boolean): Partial<RadioOption> {
  const issues = candidateIssues(selected, part);
  const block = issues.find((issue) => issue.severity === "block");
  const text = (issue: (typeof issues)[number]) => [issue.reason, issue.fix].filter(Boolean).join(" ");
  // The chosen part stays selectable even when it no longer fits.
  if (block) return chosen ? { warning: text(block) } : { unavailable: text(block) };
  const warn = issues[0];
  return warn ? { warning: text(warn) } : {};
}

/** One radio per product; the variant already chosen stands for its product. */
export function productOptions(
  entries: readonly CatalogEntry[],
  chosen: BuildPart | null,
  selected: readonly BuildPart[],
  currency: Currency,
): RadioOption[] {
  return entries.flatMap(({ product, variants }) => {
    const current = chosen?.product.id === product.id;
    const variant: Variant | undefined = current ? chosen.variant : variants[0];
    if (!variant) return [];
    return [
      {
        value: variant.sku,
        label: product.name,
        detail: formatPrice(priceIn(variant, currency)),
        ...describe({ product, variant }, selected, current),
      },
    ];
  });
}

export const variantOptions = (variants: readonly Variant[], currency: Currency): RadioOption[] =>
  variants.map((variant) => ({
    value: variant.sku,
    label: variantLabel(variant.options),
    detail: formatPrice(priceIn(variant, currency)),
  }));
