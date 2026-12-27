import "server-only";

import type { BuildPart } from "@/domain/compatibility";
import { quote, type Quote } from "@/domain/pricing";
import type { Region } from "@/domain/tax";

import { getDb } from "../db/client";
import { findDropSkus } from "../repositories/inventory";

/** One camera priced by `quote()`, exactly as the cart would price it. */
export async function quoteBuild(parts: readonly BuildPart[], region: Region, now: Date): Promise<Quote> {
  const drops = await findDropSkus(
    await getDb(),
    parts.map((part) => part.variant.sku),
  );
  const lines = parts.map((part) => ({ ...part, qty: 1, buildId: "preview", isDrop: drops.has(part.variant.sku) }));
  const quoted = quote({ lines, destination: { region }, now });
  if (!quoted.ok) throw new Error(`A build could not be priced: ${quoted.error.message}`);
  return quoted.value;
}
