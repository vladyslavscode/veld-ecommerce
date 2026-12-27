import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";

import { availability, type Availability } from "@/domain/availability";
import type { Sku } from "@/domain/catalog";
import type { DropRelease } from "@/domain/drop";

import { getDb } from "../db/client";
import { errorText, log } from "../observability/log";
import { findProductBySlug, listProducts, type CatalogEntry, type CatalogQuery } from "../repositories/catalog";
import { listDrops } from "../repositories/drop";
import { getStock } from "../repositories/inventory";

/** The catalog changes only through the seed, so it is cached. Stock is not. */
export async function getCatalog(query: CatalogQuery): Promise<CatalogEntry[]> {
  "use cache";
  cacheTag("catalog");
  cacheLife("hours");
  return listProducts(await getDb(), query);
}

export async function getProduct(slug: string): Promise<CatalogEntry | null> {
  "use cache";
  cacheTag("catalog");
  cacheLife("hours");
  return findProductBySlug(await getDb(), slug);
}

/** For names and links. Anything that depends on the dates reads `getDropSchedule`. */
export async function getDrops(): Promise<DropRelease[]> {
  "use cache";
  cacheTag("catalog");
  cacheLife("hours");
  return listDrops(await getDb());
}

/** Never cached: a cached start time could show a drop open or closed when it is not. */
export const getDropSchedule = cache(async (): Promise<DropRelease[]> => listDrops(await getDb()));

/** `null` when stock cannot be read: the catalog is still worth showing. */
export async function getAvailability(skus: readonly Sku[], now: Date): Promise<Map<Sku, Availability> | null> {
  try {
    const stock = await getStock(await getDb(), skus, now);
    return new Map([...stock].map(([id, entry]) => [id, availability({ ...entry, now })]));
  } catch (error) {
    log("error", "catalog.stock_read_failed", { error: errorText(error) });
    return null;
  }
}
