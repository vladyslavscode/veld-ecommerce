import type { Currency, Money } from "./money";

declare const brand: unique symbol;
type Brand<T, Name extends string> = T & { readonly [brand]: Name };

export type Sku = Brand<string, "Sku">;
export type ProductId = Brand<string, "ProductId">;

export const sku = (value: string): Sku => value as Sku;
export const productId = (value: string): ProductId => value as ProductId;

export type Format = "6x6" | "6x9" | "4x5";
export type Mount = "V1" | "V2";

/** Image area of each format, mm. */
export const FRAME: Readonly<Record<Format, { readonly width: number; readonly height: number }>> = {
  "6x6": { width: 56, height: 56 },
  "6x9": { width: 84, height: 56 },
  "4x5": { width: 120, height: 95 },
};

export const frameDiagonal = (format: Format): number => Math.hypot(FRAME[format].width, FRAME[format].height);

export const MOUNT_FORMATS: Readonly<Record<Mount, readonly Format[]>> = {
  V1: ["6x6", "6x9"],
  V2: ["6x9", "4x5"],
};

export type ProductStatus = "draft" | "active" | "retired";

export interface Spec {
  readonly label: string;
  readonly value: string;
}

interface ProductBase {
  readonly id: ProductId;
  readonly slug: string;
  readonly name: string;
  readonly status: ProductStatus;
  readonly specs: readonly Spec[];
}

export type Product = ProductBase &
  (
    | { readonly category: "body"; readonly compatibility: { readonly mount: Mount; readonly formats: readonly Format[] } }
    | {
        readonly category: "lens";
        readonly compatibility: {
          readonly mount: Mount;
          readonly focalLengthMm: number;
          /** Diameter of the image circle, mm. */
          readonly imageCircleMm: number;
        };
      }
    | { readonly category: "back"; readonly compatibility: { readonly format: Format } }
    | {
        readonly category: "viewfinder";
        /** Widest diagonal angle of view the finder shows, degrees. */
        readonly compatibility: { readonly maxAngleDeg: number };
      }
    | { readonly category: "accessory"; readonly compatibility: Readonly<Record<string, never>> }
  );

export type Category = Product["category"];

export interface VariantOptions {
  readonly finish?: string;
  /** Overrides the focal length of the lens product. */
  readonly focalLength?: number;
  readonly bundle?: string;
}

export interface Variant {
  readonly sku: Sku;
  readonly productId: ProductId;
  readonly options: VariantOptions;
  readonly weightGrams: number;
  /** Set per currency; prices are never converted. */
  readonly prices: Readonly<Record<Currency, number>>;
}

export const priceIn = (variant: Variant, currency: Currency): Money => ({
  amount: variant.prices[currency],
  currency,
});

// Finishes that look the same share a key.
const FINISH_KEYS: Readonly<Record<string, string>> = {
  "Black anodised": "black",
  Black: "black",
  Silver: "silver",
  "Signal yellow": "yellow",
  "Black with walnut grip": "walnut",
  "Raw brass": "brass",
  Tan: "tan",
  "Tan leather": "tan",
  Brown: "brown",
  Olive: "olive",
};

/** File name, without extension, of the render that shows this variant. */
export function renderName(slug: string, { finish }: VariantOptions): string {
  const key = finish === undefined ? undefined : FINISH_KEYS[finish];
  return key ? `${slug}-${key}` : slug;
}

export const renderPath = (slug: string, options: VariantOptions): string =>
  `/products/${renderName(slug, options)}.jpg`;

/** What tells a variant from its siblings, e.g. "Large, Olive". */
export const variantLabel = ({ bundle, finish }: VariantOptions): string =>
  [bundle, finish].filter(Boolean).join(", ") || "Standard";
