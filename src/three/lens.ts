import { Group } from "three";

import { part, V1_MOUNT } from "./assembly";
import { barrel, engrave, nameRing, textStrokes } from "./engraving";
import { fluted, knurled, prism, sector, turned, type Corner } from "./geometry";
import type { Materials } from "./materials";

export interface LensParams {
  focalLength: number;
  maxAperture: string;
  mount: string;
  apertures: readonly string[];
  metres: readonly string[];
  /** Clear radius of the front element, mm. */
  frontRadius: number;
  /** Stretches the barrel for longer focal lengths. */
  length: number;
}

/** Outer finish of a barrel. */
export type LensFinish = "black" | "silver" | "brass";

export const LENS_80: LensParams = {
  focalLength: 80,
  maxAperture: "2.8",
  mount: "V1",
  apertures: ["2.8", "4", "5.6", "8", "11", "16", "22"],
  metres: ["0.8", "1", "1.2", "1.5", "2", "3", "5", "10", "∞"],
  frontRadius: 23,
  length: 72,
};

/** Profile of a lens element between two spherical faces. Positive radius bulges towards +Z. */
function element(radius: number, z: number, thickness: number, front: number, back: number): Corner[] {
  const sag = (r: number, curvature: number) => Math.sign(curvature) * (Math.abs(curvature) - Math.sqrt(curvature ** 2 - r ** 2));
  const steps = 72;
  const face = (at: number, curvature: number) =>
    Array.from({ length: steps + 1 }, (_, i): Corner => {
      const r = (radius * i) / steps;
      return [r, at - sag(r, curvature), 0.5];
    });
  return [...face(z - thickness, back), ...face(z, front).reverse()];
}

/** Lens with the flange at z = 0 and the front element towards +Z. Units: mm. */
export function createLens(m: Materials, params: LensParams = LENS_80, finish: LensFinish = "black"): Group {
  const shell = m[finish];
  const trim = finish === "brass" ? m.brass : m.silver;
  const mark = finish === "black" ? m.white : m.ink;
  const { focalLength, maxAperture, mount, apertures, metres, frontRadius, length } = params;
  const lens = new Group();
  const { throat, flange, lugs } = V1_MOUNT;
  const end = length;
  const clear = frontRadius;

  // Rear bayonet.
  lens.add(
    part(turned([[throat - 6, -7], [throat - 1.2, -7], [throat - 1.2, 0], [throat - 6, 0]], 0.4), m.steel),
    part(turned([[throat - 6, 0], [flange - 2, 0], [flange - 2, 2.4], [throat - 6, 2.4]], 0.4), m.steel),
  );
  for (let i = 0; i < lugs; i++) {
    const a = (i * 2 * Math.PI) / lugs;
    lens.add(part(prism(sector(throat - 2, throat + 1.4, a - 0.4, a + 0.4), 1.6, { bevel: 0.2 }), m.steel, { at: [0, 0, -5.4] }));
  }

  // Barrel, back to front: base, aperture ring, index sleeve, focus ring, nose.
  lens.add(
    part(turned([[clear + 2, 2.2], [36.5, 2.2], [37.5, 7], [37.5, 8], [clear + 2, 8]], 0.4), shell),
    part(turned([[clear + 2, 8.4], [38, 8.4], [38, 8.9], [37, 8.9], [37, 12.4], [37, 20.6], [clear + 2, 20.6]], 0.35), shell),
    part(fluted(38.8, [8.7, 14.2], 32, 1.5), shell),
    part(turned([[clear + 2, 21], [36.6, 21], [36.6, 29.4], [clear + 2, 29.4]], 0.3), trim),
    part(turned([[clear + 2, 29.8], [38.2, 29.8], [38.2, 38.6], [clear + 2, 38.6]], 0.35), shell),
    part(turned([[clear + 2, 38.4], [38.6, 38.4], [38.6, 57], [clear + 2, 57]], 0.3), shell),
    part(knurled(39.4, [39.2, 56], 170, 0.7), shell),
    part(turned([[clear + 2, 57.4], [37, 57.4], [37, end - 4], [36, end - 4], [36, end - 2.6], [33.6, end - 2.6], [33.6, end - 14.5], [clear + 2, end - 14.5]], 0.35), shell),
    part(turned([[33.2, end - 3.6], [36.8, end - 3.6], [36.8, end], [33.2, end]], 0.4), trim),
  );

  // Filter thread, then the engraved name ring sloping down to the glass.
  const thread: Corner[] = [];
  for (let i = 0; i < 6; i++) thread.push([33.1, end - 0.5 - i * 0.75], [32.5, end - 0.9 - i * 0.75]);
  lens.add(
    part(turned([[34, end - 5.5], [34, end - 0.4], ...thread], 0.06), m.black),
    part(turned([[clear + 0.4, end - 14], [33.4, end - 14], [33.4, end - 5], [clear + 1.4, end - 8.2], [clear + 0.4, end - 9]], 0.25), m.black),
  );
  const slope = 3.2 / (33.4 - clear - 1.4);
  const ringRadius = (33.2 + clear + 1.4) / 2;
  const ringZ = end - 8.2 + (ringRadius - clear - 1.4) * slope;
  lens.add(
    part(engrave(textStrokes(`VELD  ${focalLength} mm  f/${maxAperture}`, 2.5, 0.9), 0.32, nameRing(ringRadius, ringZ, -1.75, slope)), m.white),
    part(engrave(textStrokes(`${mount}  6x6  6x9`, 2.5, 0.9), 0.32, nameRing(ringRadius, ringZ, 2.85, slope)), m.white),
  );

  // Optical path.
  const chamber: Corner[] = [];
  for (let i = 0; i < 7; i++) chamber.push([clear + 0.2 - i * 0.6, end - 14 - i * 2.4], [clear - 1 - i * 0.6, end - 14.8 - i * 2.4]);
  const iris = end - 33;
  lens.add(
    part(turned([[clear + 3, iris - 8], [clear + 3, end - 13.4], ...chamber, [clear - 5, iris - 8]], 0.08), m.flock),
    part(turned(element(clear + 0.3, end - 4.2, 5, 70, 120), 0.05), m.glass),
    part(turned(element(clear - 4.6, end - 19, 4, 38, -70), 0.05), m.innerGlass),
    part(turned([[0, 2.4], [clear + 1, 2.4], [clear + 1, 3], [0, 3]], 0.05), m.flock),
  );
  const blades = 9;
  const opening = 9.5;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    const blade: Corner[] = [[-6, 0], [15, 0], [13, 12], [-4, 12]];
    lens.add(part(prism(blade.map(([x, y]) => [x, y + opening, 0.4] as const), 0.16, { bevel: 0.03 }), m.black, { at: [0, 0, iris + i * 0.04], turn: [0.03, 0, a] }));
  }

  // Scales. The index sits on top (+Y); numbers fan out around it.
  const stop = 0.235;
  apertures.forEach((value, i) => {
    lens.add(part(engrave(textStrokes(value, 2.7), 0.36, barrel(37, 17, (i - 2) * stop)), mark));
    for (const side of i === 0 ? [0] : [-1, 1]) {
      const angle = side * (0.05 + i * 0.07);
      lens.add(part(engrave([[[0, -1.3], [0, 1.3]]], 0.24, barrel(36.6, 27.4, angle)), m.ink));
    }
    if (i > 0 && i % 2 === 1) {
      for (const side of [-1, 1]) {
        lens.add(part(engrave(textStrokes(value, 1.8), 0.24, barrel(36.6, 23.8, side * (0.05 + i * 0.07))), m.ink));
      }
    }
  });
  lens.add(part(engrave([[[0, -3], [0, 3]]], 0.75, barrel(36.6, 25.2)), m.yellow));
  metres.forEach((value, i) => {
    lens.add(part(engrave(textStrokes(value, 2.7), 0.36, barrel(38.2, 34.2, (4 - i) * 0.21)), mark));
  });
  lens.add(part(engrave(textStrokes("m", 2.7), 0.36, barrel(38.2, 34.2, -5 * 0.21)), m.yellow));
  return lens;
}
