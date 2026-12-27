import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { REGION_COOKIE, REGION_LABELS } from "@/config/regions";
import { parseRegion } from "@/contracts/region";
import { priceIn, renderPath, variantLabel } from "@/domain/catalog";
import { describePhase, dropPhase } from "@/domain/drop";
import { formatPrice } from "@/domain/money";
import { REGION_CURRENCY } from "@/domain/tax";
import { getAvailability, getCatalog, getDropSchedule } from "@/server/services/catalog";
import { ContentReady } from "@/ui/first-paint";

import { Buy } from "../../product/[slug]/buy";
import { DropClock } from "./clock";

export async function DropView({ params }: Pick<PageProps<"/drops/[slug]">, "params">) {
  const { slug } = await params;
  // The schedule and the server's clock, both read per request, decide the phase.
  await connection();
  const [drops, catalog] = await Promise.all([getDropSchedule(), getCatalog({})]);
  const drop = drops.find((item) => item.slug === slug);
  const entry = drop && catalog.find((item) => item.variants.some((variant) => variant.sku === drop.sku));
  const variant = entry?.variants.find((item) => item.sku === drop?.sku);
  if (!drop || !entry || !variant) notFound();

  const region = parseRegion((await cookies()).get(REGION_COOKIE)?.value);
  const price = formatPrice(priceIn(variant, REGION_CURRENCY[region]));
  const now = new Date();
  const phase = dropPhase(drop, now);
  const stock = phase === "ended" ? null : await getAvailability([drop.sku], now);
  const productHref = `/product/${entry.product.slug}`;

  return (
    <article className="scene-night grid items-start gap-x-10 gap-y-8 bg-night p-4 text-night-ink sm:p-6 lg:grid-cols-12 lg:p-10">
      <div className="relative aspect-[4/3] bg-sunken lg:col-span-7">
        <Image
          src={renderPath(entry.product.slug, variant.options)}
          alt={`${entry.product.name}, ${variantLabel(variant.options).toLowerCase()}`}
          fill
          sizes="(min-width: 1440px) 750px, (min-width: 1024px) 52vw, 100vw"
          className="object-cover"
          loading="eager"
          fetchPriority="high"
        />
      </div>

      <div className="flex flex-col gap-4 lg:col-span-5">
        <h1 className="type-display text-40">{drop.name}</h1>
        <p className="text-night-ink-2">
          {entry.product.name} in {variantLabel(variant.options).toLowerCase()}.{" "}
          <Link href={productHref} className="inline-flex min-h-11 items-center underline underline-offset-4">
            All versions and specifications
          </Link>
        </p>
        <p className="w-fit bg-filter px-2 text-15 font-medium text-ink">{describePhase(drop, now)}</p>
        {phase !== "ended" && (
          <DropClock
            key={phase}
            label={phase === "upcoming" ? "Opens in" : "Closes in"}
            msLeft={(phase === "upcoming" ? drop.startsAt : drop.endsAt).getTime() - now.getTime()}
          />
        )}
        <dl className="border-t border-night-ink-2/40">
          {[
            { label: "Run", value: `${drop.allocation} units` },
            { label: "Limit", value: `${drop.perCustomerLimit} per customer` },
            { label: "Price", value: `${price}. ${REGION_LABELS[region].note}` },
          ].map((fact) => (
            <div key={fact.label} className="grid grid-cols-3 gap-4 border-b border-night-ink-2/40 py-3">
              <dt className="text-night-ink-2">{fact.label}</dt>
              <dd className="type-spec col-span-2">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {phase === "ended" ? (
          <p>This run is over. Other versions of the {entry.product.name} are sold as usual.</p>
        ) : (
          <div className="on-surface flex flex-col gap-4 bg-surface p-4 text-ink">
            <Buy
              skus={[drop.sku]}
              selected={drop.sku}
              price={price}
              initial={stock ? Object.fromEntries(stock) : undefined}
            />
          </div>
        )}
      </div>
      <ContentReady />
    </article>
  );
}
