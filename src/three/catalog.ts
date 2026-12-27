// One shot per product and finish. The file name is what the storefront asks for:
// see `renderName` in the domain.
import type { Group } from "three";

import { createCableRelease, createCase, createFilter, createLensHood, createStrap } from "./accessories";
import { createBody, BODY_66, BODY_69 } from "./body";
import { createFieldBody, createFieldLens, type FieldLensParams } from "./field";
import { BACK_66, BACK_69, BACK_69_LONG, createFilmBack } from "./film-back";
import { createGroundGlassHood, createPrismFinder, createWaistLevelFinder, createWideFrameFinder } from "./finders";
import { createInstantBack, createSheetHolder } from "./holders";
import { createLens, LENS_80, type LensParams } from "./lens";
import type { Materials } from "./materials";

export interface Shot {
  build: (materials: Materials) => Group;
  /** Object rotation around X, Y and Z, degrees. */
  pose: readonly [number, number, number];
  /** Camera elevation, degrees. */
  elevation: number;
  /** Part of the frame the object may fill. */
  fill: number;
}

const shot = (
  build: Shot["build"],
  pose: Shot["pose"] = [0, -30, 0],
  fill = 0.74,
  elevation = 24,
): Shot => ({ build, pose, fill, elevation });

const metal = ["black", "silver"] as const;
type Metal = (typeof metal)[number];

/** One shot per finish of a product that comes in several. */
function finishes<F extends string>(slug: string, list: readonly F[], make: (finish: F) => Shot): [string, Shot][] {
  return list.map((finish) => [`${slug}-${finish}`, make(finish)]);
}

const bodyShell = (m: Materials, finish: "black" | "silver" | "yellow") =>
  finish === "yellow" ? m.yellowAnodised : m[finish];

interface V1Lens {
  params: LensParams;
  /** Scale across and along the barrel. */
  size: readonly [number, number];
}

const stops = (...values: string[]) => values;
const V1_LENSES: Record<string, V1Lens> = {
  "55mm-f45-wide": {
    params: { ...LENS_80, focalLength: 55, maxAperture: "4.5", apertures: stops("4.5", "5.6", "8", "11", "16", "22", "32"), frontRadius: 27 },
    size: [1, 0.82],
  },
  "75mm-f35-compact": {
    params: { ...LENS_80, focalLength: 75, maxAperture: "3.5", apertures: stops("3.5", "4", "5.6", "8", "11", "16", "22"), frontRadius: 18 },
    size: [0.86, 0.72],
  },
  "150mm-f4-portrait": {
    params: { ...LENS_80, focalLength: 150, maxAperture: "4", apertures: stops("4", "5.6", "8", "11", "16", "22", "32"), frontRadius: 26 },
    size: [0.95, 1.45],
  },
};

const V2_LENSES: Record<string, FieldLensParams> = {
  "90mm-f68-wide-field": { focalLength: 90, maxAperture: "6.8", cell: 30, reach: 16 },
  "135mm-f56-field": { focalLength: 135, maxAperture: "5.6", cell: 27, reach: 30 },
  "210mm-f56-long": { focalLength: 210, maxAperture: "5.6", cell: 33, reach: 52 },
};

function v1Shot({ params, size: [across, along] }: V1Lens, finish: "black" | "silver" | "brass"): Shot {
  return shot(
    (m) => {
      const lens = createLens(m, params, finish);
      lens.scale.set(across, across, along);
      return lens;
    },
    [0, -38, -24],
    0.68,
  );
}

const BACKS = { "roll-back-6x6": BACK_66, "roll-back-6x9": BACK_69, "long-roll-back-6x9": BACK_69_LONG };

export const SHOTS: Readonly<Record<string, Shot>> = Object.fromEntries<Shot>([
  ...finishes("m6-body", metal, (f) => shot((m) => createBody(m, BODY_66, m[f]))),
  ...finishes("m9-body", ["black", "silver", "yellow"], (f) => shot((m) => createBody(m, BODY_69, bodyShell(m, f)))),
  ...finishes("f45-field-body", ["black", "silver", "walnut"], (f) => shot((m) => createFieldBody(m, f), [0, -48, 0], 0.76, 22)),
  ...Object.entries(V1_LENSES).flatMap(([slug, lens]) => finishes(slug, metal, (f) => v1Shot(lens, f))),
  ...finishes("80mm-f28-standard", ["black", "silver", "brass"], (f) => v1Shot({ params: LENS_80, size: [1, 1] }, f)),
  ...Object.entries(V2_LENSES).flatMap(([slug, params]) =>
    finishes<Metal>(slug, metal, (f) => shot((m) => createFieldLens(m, params, f), [0, -36, 0], 0.72)),
  ),
  ...Object.entries(BACKS).flatMap(([slug, params]) =>
    finishes<Metal>(slug, metal, (f) => shot((m) => createFilmBack(m, params, m[f]), [0, 147, 0])),
  ),
  ["sheet-holder-4x5", shot(createSheetHolder, [0, -28, 0])],
  ["instant-back-4x5-black", shot(createInstantBack, [0, -28, 0])],
  ...finishes("waist-level-finder", metal, (f) => shot((m) => createWaistLevelFinder(m, m[f]), [0, -34, 0], 0.7)),
  ...finishes("prism-finder", metal, (f) => shot((m) => createPrismFinder(m, m[f]), [0, -48, 0], 0.7)),
  ...finishes("wide-frame-finder", metal, (f) => shot((m) => createWideFrameFinder(m, m[f]), [0, -36, 0], 0.72)),
  ...finishes("ground-glass-hood", ["black", "tan"], (f) =>
    shot((m) => createGroundGlassHood(m, f === "tan" ? m.tanLeather : m.blackLeather), [0, -34, 0], 0.7),
  ),
  ...finishes("leather-strap", ["black", "tan", "brown", "olive"], (f) =>
    shot((m) => createStrap(m, m[`${f}Leather`]), [0, -12, 0], 0.82, 52),
  ),
  ["cable-release", shot(createCableRelease, [0, 0, 0], 0.8, 50)],
  ["lens-hood-black", shot(createLensHood, [0, -34, 0], 0.66)],
  ["yellow-filter", shot(createFilter, [-8, -28, 0], 0.62)],
  ...finishes("field-case", ["olive", "black"], (f) =>
    shot((m) => createCase(m, f === "olive" ? m.oliveCanvas : m.blackCanvas), [0, -28, 0]),
  ),
]);
