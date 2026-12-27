import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { REGION_COOKIE, REGION_LABELS } from "@/config/regions";
import { parseRegion } from "@/contracts/region";
import { priceIn, renderPath, variantLabel } from "@/domain/catalog";
import { formatPrice } from "@/domain/money";
import { REGION_CURRENCY } from "@/domain/tax";
import { categoryPath, CATEGORIES } from "@/features/catalog/categories";
import { compareHref } from "@/features/compare/url-state";
import { VariantPicker } from "@/features/product/variant-picker";
import { getAvailability, getDrops, getProduct } from "@/server/services/catalog";
import { ContentReady } from "@/ui/first-paint";

import { Buy } from "./buy";

export async function ProductView({ params, searchParams }: PageProps<"/product/[slug]">) {
  const { slug } = await params;
  const { sku: wanted } = await searchParams;
  const entry = await getProduct(slug);
  if (!entry) notFound();

  const { product, variants } = entry;
  // An unknown `sku` in the URL means the first version.
  const selected = variants.find((variant) => variant.sku === wanted) ?? variants[0];
  if (!selected) notFound();

  const region = parseRegion((await cookies()).get(REGION_COOKIE)?.value);
  const currency = REGION_CURRENCY[region];
  const price = formatPrice(priceIn(selected, currency));
  const skus = variants.map((variant) => variant.sku);
  await connection();
  const stock = await getAvailability(skus, new Date());
  const drop = (await getDrops()).find((item) => item.sku === selected.sku);
  const category = CATEGORIES.find((item) => item.category === product.category);

  return (
    <article className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-12">
      <div className="relative aspect-[4/3] bg-sunken lg:col-span-7">
        <Image
          key={selected.sku}
          src={renderPath(product.slug, selected.options)}
          alt={`${product.name}, ${variantLabel(selected.options).toLowerCase()}`}
          fill
          sizes="(min-width: 1440px) 790px, (min-width: 1024px) 56vw, 100vw"
          className="object-cover"
          loading="eager"
          fetchPriority="high"
        />
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-6 lg:col-span-5 lg:col-start-8 lg:row-span-2 lg:row-start-1">
        {category && (
          <Link
            href={categoryPath(product.category)}
            className="-mb-3 inline-flex min-h-11 items-center self-start text-15 text-link underline"
          >
            {category.label}
          </Link>
        )}
        <h1 className="type-display text-40">{product.name}</h1>
        <div>
          <p className="type-spec text-28">{price}</p>
          <p className="text-13 text-ink-3">{REGION_LABELS[region].note}</p>
        </div>
        <VariantPicker slug={product.slug} variants={variants} selected={selected} currency={currency} />
        <Buy
          skus={skus}
          selected={selected.sku}
          price={price}
          initial={stock ? Object.fromEntries(stock) : undefined}
        />
        <div className="flex flex-wrap gap-x-4">
          {drop && (
            <Link href={`/drops/${drop.slug}`} className="inline-flex min-h-11 items-center text-15 text-link underline">
              About this drop
            </Link>
          )}
          <Link
            href={compareHref({ sku: [selected.sku], diff: null })}
            className="inline-flex min-h-11 items-center text-15 text-link underline"
          >
            Compare with others
          </Link>
        </div>
      </div>

      <section aria-labelledby="specs" className="lg:col-span-7">
        <h2 id="specs" className="type-display text-28">
          Specifications
        </h2>
        <dl className="mt-4 border-t border-line">
          {[
            ...product.specs.filter((spec) => spec.label !== "Weight"),
            { label: "Weight", value: `${selected.weightGrams.toLocaleString("en-US")} g` },
            { label: "SKU", value: selected.sku },
          ].map((spec) => (
            <div key={spec.label} className="grid grid-cols-2 gap-4 border-b border-line py-3">
              <dt className="text-ink-3">{spec.label}</dt>
              <dd className="type-spec">{spec.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <ContentReady />
    </article>
  );
}
