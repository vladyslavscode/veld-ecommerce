import { productId, sku, type Format, type Mount, type Product, type Variant } from "@/domain/catalog";
import type { BuildPart } from "@/domain/compatibility";
import type { QuoteLine } from "@/domain/pricing";
import type { Promotion } from "@/domain/promotions";

export const NOW = new Date("2026-06-15T12:00:00Z");

const base = (name: string) => ({
  id: productId(name),
  slug: name,
  name,
  status: "active" as const,
  specs: [],
});

export function part(product: Product, price = 100_000, weightGrams = 800): BuildPart {
  const variant: Variant = {
    sku: sku(`${product.id}-std`),
    productId: product.id,
    options: {},
    weightGrams,
    prices: { USD: price, GBP: price, EUR: price },
  };
  return { product, variant };
}

export const body = (mount: Mount = "V1", formats: readonly Format[] = ["6x6", "6x9"], price?: number) =>
  part({ ...base(`body-${mount}`), category: "body", compatibility: { mount, formats } }, price);

export const lens = (imageCircleMm = 120, mount: Mount = "V1", focalLengthMm = 80, price?: number) =>
  part(
    { ...base(`lens-${focalLengthMm}-${mount}`), category: "lens", compatibility: { mount, focalLengthMm, imageCircleMm } },
    price,
  );

export const back = (format: Format = "6x9", price?: number) =>
  part({ ...base(`back-${format}`), category: "back", compatibility: { format } }, price);

export const finder = (maxAngleDeg: number) =>
  part({ ...base("finder"), category: "viewfinder", compatibility: { maxAngleDeg } });

export const accessory = (price?: number, weightGrams?: number) =>
  part({ ...base("strap"), category: "accessory", compatibility: {} }, price, weightGrams);

export const line = (item: BuildPart, extra: Partial<Omit<QuoteLine, keyof BuildPart>> = {}): QuoteLine => ({
  ...item,
  qty: 1,
  isDrop: false,
  ...extra,
});

export const promotion = (overrides: Partial<Promotion> = {}): Promotion => ({
  code: "FILM10",
  effect: { type: "percent", percent: 10 },
  startsAt: new Date("2026-01-01T00:00:00Z"),
  endsAt: new Date("2027-01-01T00:00:00Z"),
  excludeDrops: true,
  ...overrides,
});
