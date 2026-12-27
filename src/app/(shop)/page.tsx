import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { brand } from "@/config/brand";
import { MOUNT_FORMATS, renderPath, type Category, type Mount } from "@/domain/catalog";
import { CATEGORIES, categoryPath } from "@/features/catalog/categories";
import { getCatalog } from "@/server/services/catalog";
import { buttonStyles } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";

import { HomeDrops } from "./home-drops";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const linkStyles = "inline-flex min-h-11 items-center text-link underline underline-offset-4";

/** Cell width per category on the 4, 8 and 12 column grids. */
const TILES: Record<Category, { span: string; sizes: string }> = {
  body: { span: "col-span-4 sm:col-span-8 lg:col-span-6", sizes: "(min-width: 1440px) 672px, (min-width: 1024px) 48vw, 100vw" },
  lens: { span: "col-span-4 sm:col-span-8 lg:col-span-6", sizes: "(min-width: 1440px) 672px, (min-width: 1024px) 48vw, 100vw" },
  back: { span: "col-span-2 sm:col-span-4 lg:col-span-4", sizes: "(min-width: 1440px) 440px, (min-width: 1024px) 32vw, 50vw" },
  viewfinder: { span: "col-span-2 sm:col-span-4 lg:col-span-4", sizes: "(min-width: 1440px) 440px, (min-width: 1024px) 32vw, 50vw" },
  accessory: { span: "col-span-4 sm:col-span-8 lg:col-span-4", sizes: "(min-width: 1440px) 440px, (min-width: 1024px) 32vw, 100vw" },
};

const list = new Intl.ListFormat("en-GB");

export default async function HomePage() {
  const catalog = await getCatalog({});
  const inCategory = (category: Category) => catalog.filter((entry) => entry.product.category === category);

  return (
    <>
      <section className="grid items-center gap-x-10 gap-y-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h1 className="type-display text-display">Modular film cameras</h1>
          <p className="mt-4 max-w-[66ch] text-ink-2">
            Medium and large format. A {brand.name} camera is a body, a lens and a film back that you choose one by one:{" "}
            {inCategory("body").length}{" "}
            bodies, {inCategory("lens").length} lenses, {inCategory("back").length} backs. The configurator shows
            which fit together and why the others do not, and takes 5% off a complete set.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/configure" className={buttonStyles("primary")}>
              Build a camera
            </Link>
            <Link href="/shop" className={buttonStyles("secondary")}>
              Browse all parts
            </Link>
          </div>
        </div>
        <div className="relative aspect-[4/3] bg-sunken lg:col-span-7">
          <Image
            src={renderPath("m9-body", { finish: "Black anodised" })}
            alt="M9 Body, black anodised"
            fill
            sizes="(min-width: 1440px) 790px, (min-width: 1024px) 56vw, 100vw"
            className="object-cover"
            loading="eager"
            fetchPriority="high"
          />
        </div>
      </section>

      <Suspense fallback={<Skeleton className="mt-18 h-96 w-full" />}>
        <HomeDrops />
      </Suspense>

      <section aria-labelledby="mounts" className="mt-18 grid gap-x-10 gap-y-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 id="mounts" className="type-display text-28">
            Two mounts decide what fits
          </h2>
          <p className="mt-3 max-w-[66ch] text-ink-2">
            A lens has to match the body&apos;s mount, a back has to be a format the body takes, and the lens has to
            cover that format.
          </p>
        </div>
        <ul className="border-t border-line lg:col-span-7">
          {(Object.keys(MOUNT_FORMATS) as Mount[]).map((mount) => (
            <li key={mount} className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line py-2">
              <p className="type-spec text-21">
                {mount}: {list.format(MOUNT_FORMATS[mount])}
              </p>
              <Link href={`/shop?mount=${mount}`} className={linkStyles}>
                Parts for {mount}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="parts" className="mt-18">
        <h2 id="parts" className="type-display text-28">
          The parts
        </h2>
        <ul className="mt-6 grid grid-cols-4 gap-x-3 gap-y-8 sm:grid-cols-8 sm:gap-x-4 lg:grid-cols-12 lg:gap-x-6">
          {CATEGORIES.map(({ category, label }) => {
            const entries = inCategory(category);
            const [first] = entries;
            const variant = first?.variants[0];
            return (
              <li key={category} className={`relative ${TILES[category].span}`}>
                <div className="relative aspect-[4/3] bg-sunken">
                  {first && variant && (
                    <Image
                      src={renderPath(first.product.slug, variant.options)}
                      // The name below is the link and says what this is.
                      alt=""
                      fill
                      sizes={TILES[category].sizes}
                      className="object-cover"
                    />
                  )}
                </div>
                <h3 className="mt-3 text-17 font-medium">
                  {/* The link covers the whole tile. */}
                  <Link href={categoryPath(category)} className="after:absolute after:inset-0 hover:underline">
                    {label}
                  </Link>
                </h3>
                <p className="type-spec text-13 text-ink-3">
                  {entries.length} {entries.length === 1 ? "product" : "products"}
                </p>
              </li>
            );
          })}
        </ul>
        <p className="mt-6">
          <Link href="/compare" className={linkStyles}>
            Compare products side by side
          </Link>
        </p>
      </section>
    </>
  );
}
