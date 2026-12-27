import "server-only";

import { and, asc, desc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";

import {
  frameDiagonal,
  MOUNT_FORMATS,
  productId,
  sku,
  type Category,
  type Format,
  type Mount,
  type Product,
  type Sku,
  type Variant,
} from "@/domain/catalog";
import type { BuildPart } from "@/domain/compatibility";
import type { Currency } from "@/domain/money";

import type { Db } from "../db/client";
import { productShape, variantOptions } from "../db/codecs";
import { products, variants } from "../db/schema";

export interface CatalogEntry {
  readonly product: Product;
  readonly variants: readonly Variant[];
}

function toProduct(row: typeof products.$inferSelect): Product {
  const parsed = productShape.parse(row);
  return { ...parsed, id: productId(parsed.id) };
}

function toVariant(row: typeof variants.$inferSelect): Variant {
  return {
    sku: sku(row.sku),
    productId: productId(row.productId),
    options: variantOptions.parse(row.options),
    weightGrams: row.weightGrams,
    prices: { USD: row.priceUsd, GBP: row.priceGbp, EUR: row.priceEur },
  };
}

export interface CatalogQuery {
  readonly category?: Category;
  /** Every word must match the name, a spec or a variant option. */
  readonly search?: string;
  readonly mounts?: readonly Mount[];
  readonly formats?: readonly Format[];
  readonly sort?: "featured" | "price-asc" | "price-desc" | "name";
  /** Whose prices `sort` compares. */
  readonly currency?: Currency;
}

const PRICE_COLUMN = { USD: "price_usd", GBP: "price_gbp", EUR: "price_eur" } as const;

function matchesWord(word: string): SQL | undefined {
  const pattern = `%${word.replace(/[\\%_]/g, "\\$&")}%`;
  return or(
    ilike(products.name, pattern),
    sql`${products.category}::text ilike ${pattern}`,
    sql`exists (select 1 from jsonb_array_elements(${products.specs}) as spec
      where spec->>'label' ilike ${pattern} or spec->>'value' ilike ${pattern})`,
    sql`exists (select 1 from ${variants} as v where v.product_id = ${products.id}
      and (v.options->>'finish' ilike ${pattern} or v.options->>'bundle' ilike ${pattern}))`,
  );
}

/** Bodies that take the format, backs of it and lenses whose image circle covers it. */
function takesFormat(format: Format): SQL | undefined {
  const mounts = (Object.keys(MOUNT_FORMATS) as Mount[]).filter((mount) => MOUNT_FORMATS[mount].includes(format));
  return or(
    and(eq(products.category, "body"), sql`${products.compatibility}->'formats' ? ${format}`),
    and(eq(products.category, "back"), sql`${products.compatibility}->>'format' = ${format}`),
    and(
      eq(products.category, "lens"),
      inArray(sql`${products.compatibility}->>'mount'`, mounts),
      sql`(${products.compatibility}->>'imageCircleMm')::numeric >= ${frameDiagonal(format)}`,
    ),
  );
}

function orderOf({ sort = "featured", currency = "USD" }: CatalogQuery): SQL[] {
  const lowest = sql`(select min(v.${sql.identifier(PRICE_COLUMN[currency])}) from ${variants} as v
    where v.product_id = ${products.id})`;
  const first = { featured: [], "price-asc": [asc(lowest)], "price-desc": [desc(lowest)], name: [asc(products.name)] };
  return [...first[sort], asc(products.position), asc(variants.position)];
}

/** Active products matching the query, each with all of its variants. */
export async function listProducts(db: Db, query: CatalogQuery = {}): Promise<CatalogEntry[]> {
  const words = query.search?.trim().split(/\s+/).filter(Boolean) ?? [];
  const rows = await db
    .select()
    .from(products)
    .innerJoin(variants, eq(variants.productId, products.id))
    .where(
      and(
        eq(products.status, "active"),
        query.category && eq(products.category, query.category),
        query.mounts?.length ? inArray(sql`${products.compatibility}->>'mount'`, [...query.mounts]) : undefined,
        query.formats?.length ? or(...query.formats.map(takesFormat)) : undefined,
        ...words.map(matchesWord),
      ),
    )
    .orderBy(...orderOf(query));

  const entries = new Map<string, { product: Product; variants: Variant[] }>();
  for (const row of rows) {
    let entry = entries.get(row.products.id);
    if (!entry) {
      entry = { product: toProduct(row.products), variants: [] };
      entries.set(row.products.id, entry);
    }
    entry.variants.push(toVariant(row.variants));
  }
  return [...entries.values()];
}

export async function findProductBySlug(db: Db, slug: string): Promise<CatalogEntry | null> {
  const rows = await db
    .select()
    .from(products)
    .innerJoin(variants, eq(variants.productId, products.id))
    .where(and(eq(products.slug, slug), eq(products.status, "active")))
    .orderBy(asc(variants.position));

  const first = rows[0];
  if (!first) return null;
  return { product: toProduct(first.products), variants: rows.map((row) => toVariant(row.variants)) };
}

/**
 * Parts for the given SKUs, whatever the product status: a cart may still hold a
 * retired one. Unknown SKUs are absent from the result.
 */
export async function findParts(db: Db, skus: readonly Sku[]): Promise<Map<Sku, BuildPart>> {
  if (skus.length === 0) return new Map();
  const rows = await db
    .select()
    .from(variants)
    .innerJoin(products, eq(variants.productId, products.id))
    .where(inArray(variants.sku, [...skus]));

  return new Map(
    rows.map((row) => [sku(row.variants.sku), { product: toProduct(row.products), variant: toVariant(row.variants) }]),
  );
}
