import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";

import { renderPath } from "@/domain/catalog";
import { currentDrops, describePhase } from "@/domain/drop";
import { errorText, log } from "@/server/observability/log";
import { getCatalog, getDropSchedule } from "@/server/services/catalog";

/** Open and announced drops. Nothing when there is none; a failure does not take the page down. */
export async function HomeDrops() {
  // Which drops are open depends on the clock and the schedule, so both are read for a request.
  await connection();
  const data = await Promise.all([getDropSchedule(), getCatalog({})]).catch((error: unknown) => {
    log("error", "home.drops_read_failed", { error: errorText(error) });
    return null;
  });
  if (!data) return null;
  const [drops, catalog] = data;
  const now = new Date();
  const shown = currentDrops(drops, now).flatMap((drop) => {
    const entry = catalog.find((item) => item.variants.some((variant) => variant.sku === drop.sku));
    const variant = entry?.variants.find((item) => item.sku === drop.sku);
    return entry && variant ? [{ drop, src: renderPath(entry.product.slug, variant.options) }] : [];
  });
  if (shown.length === 0) return null;

  return (
    <section aria-labelledby="drops" className="scene-night mt-18 bg-night p-4 text-night-ink sm:p-6 lg:p-10">
      <h2 id="drops" className="type-display text-28">
        Limited runs
      </h2>
      <ul className="mt-6 grid gap-6 lg:grid-cols-12">
        {shown.map(({ drop, src }, index) => (
          <li key={drop.slug} className={index === 0 ? "lg:col-span-7" : "lg:col-span-5"}>
            <div className="relative aspect-[4/3] bg-sunken">
              <Image
                src={src}
                alt=""
                fill
                sizes="(min-width: 1440px) 750px, (min-width: 1024px) 52vw, 100vw"
                className="object-cover"
              />
            </div>
            <h3 className="mt-3 text-21 font-medium">
              <Link href={`/drops/${drop.slug}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                {drop.name}
              </Link>
            </h3>
            <p className="w-fit bg-filter px-2 text-15 font-medium text-ink">{describePhase(drop, now)}</p>
            <p className="mt-1 text-15 text-night-ink-2">
              A run of {drop.allocation}, limit {drop.perCustomerLimit} per customer.
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
