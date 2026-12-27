import "server-only";

import type { Format, Mount, Spec, VariantOptions } from "@/domain/catalog";

// Demonstration catalog. Every product, price and stock level is invented.

/** Whole units of USD, GBP and EUR; the seed stores minor units. */
export type Price = readonly [usd: number, gbp: number, eur: number];

export interface SeedVariant {
  readonly sku: string;
  readonly options: VariantOptions;
  readonly weightGrams: number;
  readonly price: Price;
  /** Units on hand; `DEFAULT_STOCK` when omitted. */
  readonly stock?: number;
}

export type SeedProduct = {
  readonly slug: string;
  readonly name: string;
  readonly specs: readonly Spec[];
  readonly variants: readonly SeedVariant[];
} & (
  | { readonly category: "body"; readonly compatibility: { readonly mount: Mount; readonly formats: readonly Format[] } }
  | {
      readonly category: "lens";
      readonly compatibility: { readonly mount: Mount; readonly focalLengthMm: number; readonly imageCircleMm: number };
    }
  | { readonly category: "back"; readonly compatibility: { readonly format: Format } }
  | { readonly category: "viewfinder"; readonly compatibility: { readonly maxAngleDeg: number } }
  | { readonly category: "accessory"; readonly compatibility: Readonly<Record<string, never>> }
);

export const DEFAULT_STOCK = 8;

const specs = (...pairs: readonly (readonly [string, string])[]): Spec[] =>
  pairs.map(([label, value]) => ({ label, value }));

/** One variant per finish, sharing weight and price. */
function finishes(
  prefix: string,
  weightGrams: number,
  price: Price,
  list: readonly (readonly [code: string, finish: string, stock?: number])[],
): SeedVariant[] {
  return list.map(([code, finish, stock]) => ({
    sku: `${prefix}-${code}`,
    options: { finish },
    weightGrams,
    price,
    ...(stock === undefined ? {} : { stock }),
  }));
}

export const SEED_PRODUCTS: readonly SeedProduct[] = [
  // Bodies
  {
    slug: "m6-body",
    name: "M6 Body",
    category: "body",
    compatibility: { mount: "V1", formats: ["6x6"] },
    specs: specs(["Mount", "V1"], ["Formats", "6x6"], ["Shell", "Machined aluminium"], ["Weight", "720 g"]),
    variants: finishes("BD-M6", 720, [1650, 1390, 1690], [["BLK", "Black anodised"], ["SLV", "Silver"]]),
  },
  {
    slug: "m9-body",
    name: "M9 Body",
    category: "body",
    compatibility: { mount: "V1", formats: ["6x6", "6x9"] },
    specs: specs(["Mount", "V1"], ["Formats", "6x6, 6x9"], ["Shell", "Machined aluminium"], ["Weight", "890 g"]),
    variants: [
      ...finishes("BD-M9", 890, [2100, 1790, 2150], [["BLK", "Black anodised"], ["SLV", "Silver"]]),
      // The upcoming drop.
      { sku: "BD-M9-YEL", options: { finish: "Signal yellow" }, weightGrams: 890, price: [2350, 1990, 2390], stock: 40 },
    ],
  },
  {
    slug: "f45-field-body",
    name: "F45 Field Body",
    category: "body",
    compatibility: { mount: "V2", formats: ["6x9", "4x5"] },
    specs: specs(["Mount", "V2"], ["Formats", "6x9, 4x5"], ["Front rise", "38 mm"], ["Weight", "1,640 g"]),
    variants: [
      ...finishes("BD-F45", 1640, [3200, 2690, 3250], [["BLK", "Black anodised"]]),
      // Sold out of stock, open for preorder.
      { sku: "BD-F45-SLV", options: { finish: "Silver" }, weightGrams: 1640, price: [3200, 2690, 3250], stock: 0 },
      ...finishes("BD-F45", 1710, [3550, 2990, 3600], [["WAL", "Black with walnut grip"]]),
    ],
  },

  // Lenses, V1
  {
    slug: "55mm-f45-wide",
    name: "55mm f/4.5 Wide",
    category: "lens",
    compatibility: { mount: "V1", focalLengthMm: 55, imageCircleMm: 112 },
    specs: specs(["Mount", "V1"], ["Focal length", "55 mm"], ["Aperture", "f/4.5 to f/32"], ["Image circle", "112 mm"]),
    variants: finishes("LN-55", 640, [1480, 1250, 1520], [["BLK", "Black"], ["SLV", "Silver"]]),
  },
  {
    slug: "75mm-f35-compact",
    name: "75mm f/3.5 Compact",
    category: "lens",
    compatibility: { mount: "V1", focalLengthMm: 75, imageCircleMm: 90 },
    specs: specs(["Mount", "V1"], ["Focal length", "75 mm"], ["Aperture", "f/3.5 to f/22"], ["Image circle", "90 mm"]),
    variants: finishes("LN-75", 310, [890, 750, 920], [["BLK", "Black"], ["SLV", "Silver", 2]]),
  },
  {
    slug: "80mm-f28-standard",
    name: "80mm f/2.8 Standard",
    category: "lens",
    compatibility: { mount: "V1", focalLengthMm: 80, imageCircleMm: 105 },
    specs: specs(["Mount", "V1"], ["Focal length", "80 mm"], ["Aperture", "f/2.8 to f/22"], ["Image circle", "105 mm"]),
    variants: [
      ...finishes("LN-80", 520, [1450, 1220, 1490], [["BLK", "Black"], ["SLV", "Silver"]]),
      // The live drop.
      { sku: "LN-80-BRS", options: { finish: "Raw brass" }, weightGrams: 610, price: [1750, 1480, 1790], stock: 30 },
    ],
  },
  {
    slug: "150mm-f4-portrait",
    name: "150mm f/4 Portrait",
    category: "lens",
    compatibility: { mount: "V1", focalLengthMm: 150, imageCircleMm: 130 },
    specs: specs(["Mount", "V1"], ["Focal length", "150 mm"], ["Aperture", "f/4 to f/32"], ["Image circle", "130 mm"]),
    variants: finishes("LN-150", 780, [1690, 1420, 1720], [["BLK", "Black"], ["SLV", "Silver", 0]]),
  },

  // Lenses, V2
  {
    slug: "90mm-f68-wide-field",
    name: "90mm f/6.8 Wide Field",
    category: "lens",
    compatibility: { mount: "V2", focalLengthMm: 90, imageCircleMm: 158 },
    specs: specs(["Mount", "V2"], ["Focal length", "90 mm"], ["Aperture", "f/6.8 to f/45"], ["Image circle", "158 mm"]),
    variants: finishes("LN-90", 420, [1390, 1170, 1420], [["BLK", "Black"], ["SLV", "Silver"]]),
  },
  {
    slug: "135mm-f56-field",
    name: "135mm f/5.6 Field",
    category: "lens",
    compatibility: { mount: "V2", focalLengthMm: 135, imageCircleMm: 200 },
    specs: specs(["Mount", "V2"], ["Focal length", "135 mm"], ["Aperture", "f/5.6 to f/45"], ["Image circle", "200 mm"]),
    variants: finishes("LN-135", 480, [1590, 1340, 1620], [["BLK", "Black"], ["SLV", "Silver"]]),
  },
  {
    slug: "210mm-f56-long",
    name: "210mm f/5.6 Long",
    category: "lens",
    compatibility: { mount: "V2", focalLengthMm: 210, imageCircleMm: 260 },
    specs: specs(["Mount", "V2"], ["Focal length", "210 mm"], ["Aperture", "f/5.6 to f/64"], ["Image circle", "260 mm"]),
    variants: finishes("LN-210", 760, [1980, 1670, 2020], [["BLK", "Black"], ["SLV", "Silver", 1]]),
  },

  // Backs
  {
    slug: "roll-back-6x6",
    name: "6x6 Roll Back",
    category: "back",
    compatibility: { format: "6x6" },
    specs: specs(["Format", "6x6"], ["Film", "120"], ["Frames", "12"]),
    variants: finishes("BK-66", 390, [480, 400, 490], [["BLK", "Black"], ["SLV", "Silver"]]),
  },
  {
    slug: "roll-back-6x9",
    name: "6x9 Roll Back",
    category: "back",
    compatibility: { format: "6x9" },
    specs: specs(["Format", "6x9"], ["Film", "120"], ["Frames", "8"]),
    variants: finishes("BK-69", 460, [520, 440, 530], [["BLK", "Black"], ["SLV", "Silver"]]),
  },
  {
    slug: "long-roll-back-6x9",
    name: "6x9 Long Roll Back",
    category: "back",
    compatibility: { format: "6x9" },
    specs: specs(["Format", "6x9"], ["Film", "220"], ["Frames", "16"]),
    variants: finishes("BK-69L", 540, [690, 580, 700], [["BLK", "Black"], ["SLV", "Silver", 0]]),
  },
  {
    slug: "sheet-holder-4x5",
    name: "4x5 Sheet Holder",
    category: "back",
    compatibility: { format: "4x5" },
    specs: specs(["Format", "4x5"], ["Film", "Sheet"], ["Sheets", "2 per holder"]),
    variants: [
      { sku: "BK-45S-1", options: { bundle: "Single holder" }, weightGrams: 240, price: [120, 100, 125], stock: 24 },
      { sku: "BK-45S-3", options: { bundle: "Set of three" }, weightGrams: 720, price: [330, 280, 340] },
    ],
  },
  {
    slug: "instant-back-4x5",
    name: "4x5 Instant Back",
    category: "back",
    compatibility: { format: "4x5" },
    specs: specs(["Format", "4x5"], ["Film", "Instant pack"], ["Frames", "10"]),
    // The only unit is held by the seeded checkout.
    variants: finishes("BK-45I", 610, [640, 540, 650], [["BLK", "Black", 1]]),
  },

  // Viewfinders
  {
    slug: "waist-level-finder",
    name: "Waist-Level Finder",
    category: "viewfinder",
    compatibility: { maxAngleDeg: 65 },
    specs: specs(["Type", "Folding hood"], ["Covers up to", "65°"]),
    variants: finishes("VF-WL", 180, [260, 220, 270], [["BLK", "Black"], ["SLV", "Silver"]]),
  },
  {
    slug: "prism-finder",
    name: "Eye-Level Prism Finder",
    category: "viewfinder",
    compatibility: { maxAngleDeg: 75 },
    specs: specs(["Type", "Pentaprism"], ["Covers up to", "75°"]),
    variants: finishes("VF-PR", 520, [680, 570, 690], [["BLK", "Black"], ["SLV", "Silver", 3]]),
  },
  {
    slug: "wide-frame-finder",
    name: "Wide Frame Finder",
    category: "viewfinder",
    compatibility: { maxAngleDeg: 95 },
    specs: specs(["Type", "Bright frame"], ["Covers up to", "95°"]),
    variants: finishes("VF-WD", 150, [340, 290, 350], [["BLK", "Black"], ["SLV", "Silver"]]),
  },
  {
    slug: "ground-glass-hood",
    name: "Ground Glass Hood",
    category: "viewfinder",
    compatibility: { maxAngleDeg: 90 },
    specs: specs(["Type", "Loupe hood"], ["Covers up to", "90°"]),
    variants: finishes("VF-GG", 230, [210, 180, 215], [["BLK", "Black"], ["TAN", "Tan leather"]]),
  },

  // Accessories
  {
    slug: "leather-strap",
    name: "Leather Strap",
    category: "accessory",
    compatibility: {},
    specs: specs(["Material", "Vegetable-tanned leather"], ["Length", "110 cm"]),
    variants: finishes("AC-STRAP", 120, [95, 80, 95], [["BLK", "Black", 25], ["TAN", "Tan", 25], ["BRN", "Brown", 25], ["OLV", "Olive", 2]]),
  },
  {
    slug: "cable-release",
    name: "Cable Release",
    category: "accessory",
    compatibility: {},
    specs: specs(["Thread", "Standard conical"]),
    variants: [
      { sku: "AC-CABLE-30", options: { bundle: "30 cm" }, weightGrams: 40, price: [28, 24, 29], stock: 40 },
      { sku: "AC-CABLE-50", options: { bundle: "50 cm" }, weightGrams: 55, price: [34, 29, 35], stock: 40 },
      { sku: "AC-CABLE-100", options: { bundle: "100 cm" }, weightGrams: 80, price: [42, 36, 43] },
    ],
  },
  {
    slug: "lens-hood",
    name: "Lens Hood",
    category: "accessory",
    compatibility: {},
    specs: specs(["Material", "Aluminium"], ["Fit", "Push-on"]),
    variants: [
      { sku: "AC-HOOD-STD", options: { bundle: "Standard", finish: "Black" }, weightGrams: 60, price: [55, 46, 56] },
      { sku: "AC-HOOD-WD", options: { bundle: "Wide", finish: "Black" }, weightGrams: 70, price: [65, 55, 66] },
      { sku: "AC-HOOD-TL", options: { bundle: "Long", finish: "Black" }, weightGrams: 95, price: [75, 63, 76] },
    ],
  },
  {
    slug: "yellow-filter",
    name: "Yellow Filter",
    category: "accessory",
    compatibility: {},
    specs: specs(["Glass", "Coated"], ["Effect", "Darkens blue sky"]),
    variants: [
      { sku: "AC-FILT-52", options: { bundle: "52 mm" }, weightGrams: 35, price: [45, 38, 46] },
      { sku: "AC-FILT-67", options: { bundle: "67 mm" }, weightGrams: 50, price: [60, 50, 61] },
      { sku: "AC-FILT-82", options: { bundle: "82 mm" }, weightGrams: 70, price: [80, 67, 82], stock: 0 },
    ],
  },
  {
    slug: "field-case",
    name: "Field Case",
    category: "accessory",
    compatibility: {},
    specs: specs(["Material", "Waxed canvas"], ["Inserts", "Removable dividers"]),
    variants: [
      { sku: "AC-CASE-S", options: { bundle: "Small", finish: "Olive" }, weightGrams: 650, price: [180, 150, 185] },
      { sku: "AC-CASE-L", options: { bundle: "Large", finish: "Olive" }, weightGrams: 1100, price: [260, 220, 265] },
      { sku: "AC-CASE-LB", options: { bundle: "Large", finish: "Black" }, weightGrams: 1100, price: [260, 220, 265] },
    ],
  },
];

/** Variants that take part in a drop, a preorder or the seeded checkout. */
/** Addresses of the two seeded drops, also the drop pages rendered ahead. */
export const SEED_DROP_SLUGS = { live: "raw-brass-80", upcoming: "signal-yellow-m9" } as const;

export const SEED_STATES = {
  liveDrop: "LN-80-BRS",
  upcomingDrop: "BD-M9-YEL",
  preorder: "BD-F45-SLV",
  held: "BK-45I-BLK",
} as const;
