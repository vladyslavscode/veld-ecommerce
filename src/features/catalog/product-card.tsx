import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

import { describeAvailability, type Availability } from "@/domain/availability";
import { renderPath, type Category, type Product, type Variant } from "@/domain/catalog";
import { formatPrice, money, type Currency } from "@/domain/money";
import { Status } from "@/ui/status";

/** Cell width follows the category: 4, 8 and 12 column grids. */
const CELL: Record<Category, { readonly span: string; readonly sizes: string }> = {
  body: { span: "col-span-4 sm:col-span-8 lg:col-span-6", sizes: "(min-width: 1440px) 672px, (min-width: 1024px) 48vw, 100vw" },
  lens: { span: "col-span-2 sm:col-span-4 lg:col-span-3", sizes: "(min-width: 1440px) 324px, (min-width: 1024px) 24vw, 50vw" },
  back: { span: "col-span-2 sm:col-span-4 lg:col-span-4", sizes: "(min-width: 1440px) 440px, (min-width: 1024px) 32vw, 50vw" },
  viewfinder: { span: "col-span-2 sm:col-span-4 lg:col-span-3", sizes: "(min-width: 1440px) 324px, (min-width: 1024px) 24vw, 50vw" },
  accessory: { span: "col-span-2 sm:col-span-4 lg:col-span-3", sizes: "(min-width: 1440px) 324px, (min-width: 1024px) 24vw, 50vw" },
};

export const GRID = "grid grid-cols-4 gap-x-3 gap-y-8 sm:grid-cols-8 sm:gap-x-4 lg:grid-cols-12 lg:gap-x-6";

export const cellStyle = (category: Category): string => CELL[category].span;

function keySpecs(product: Product): string {
  switch (product.category) {
    case "body":
      return `${product.compatibility.mount} mount · ${product.compatibility.formats.join(", ")}`;
    case "lens":
      return `${product.compatibility.mount} mount · ${product.compatibility.imageCircleMm} mm image circle`;
    case "back":
      return `${product.compatibility.format} · ${product.specs[1]?.value ?? ""} film`;
    case "viewfinder":
      return `Covers up to ${product.compatibility.maxAngleDeg}°`;
    case "accessory":
      return product.specs[0] ? `${product.specs[0].label}: ${product.specs[0].value}` : "";
  }
}

export function ProductCard({
  product,
  variants,
  currency,
  status,
  eager,
}: {
  product: Product;
  variants: readonly Variant[];
  currency: Currency;
  status: ReactNode;
  /** True for the one image that is the largest paint of the page. */
  eager: boolean;
}) {
  const prices = variants.map((variant) => variant.prices[currency]);
  const low = Math.min(...prices);
  const [first] = variants;

  return (
    <article className="relative flex h-full flex-col">
      <div className="relative aspect-[4/3] bg-sunken">
        {first && (
          <Image
            src={renderPath(product.slug, first.options)}
            // The name below is the link and says what this is.
            alt=""
            fill
            sizes={CELL[product.category].sizes}
            className="object-cover"
            {...(eager && { loading: "eager", fetchPriority: "high" })}
          />
        )}
      </div>
      <h2 className="mt-3 text-17 font-medium leading-snug">
        {/* The link covers the whole card. */}
        <Link href={`/product/${product.slug}`} className="after:absolute after:inset-0 hover:underline">
          {product.name}
        </Link>
      </h2>
      <p className="type-spec text-13 text-ink-3">{keySpecs(product)}</p>
      <p className="type-spec mt-1 text-17">
        {prices.some((price) => price !== low) && <span className="text-ink-3">from </span>}
        {formatPrice(money(low, currency))}
      </p>
      <div className="mt-1 min-h-6">{status}</div>
    </article>
  );
}

export function CardStatus({ value, drop }: { value: Availability | undefined; drop: string | undefined }) {
  if (!value) return <Status tone="neutral" label="Availability unknown" />;
  return (
    <>
      <Status {...describeAvailability(value)} />
      {drop && <p className="mt-1 w-fit bg-filter px-2 text-13 text-ink">{drop}</p>}
    </>
  );
}
