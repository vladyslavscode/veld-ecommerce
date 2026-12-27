// The 4x5 field camera and the lenses that ride on its front standard.
import { CatmullRomCurve3, Group, TubeGeometry, Vector3 } from "three";

import { knob, part, place, screw } from "./assembly";
import { engrave, flat, nameRing, textStrokes } from "./engraving";
import { circleHole, knurled, prism, rect, rectHole, turned } from "./geometry";
import type { Materials } from "./materials";

export type FieldBodyFinish = "black" | "silver" | "walnut";

/** Folding field camera on its rail, lens board towards +Z. Units: mm. */
export function createFieldBody(m: Materials, finish: FieldBodyFinish = "black"): Group {
  const shell = finish === "silver" ? m.silver : m.black;
  const grip = finish === "walnut" ? m.walnut : m.leather;
  const camera = new Group();
  const size = 156;

  // Rail with a focusing knob on each side.
  camera.add(part(prism(rect(58, 14, 3), 190, { bevel: 1 }), shell, { at: [0, -92, -95] }));
  for (const x of [-18, 18]) camera.add(part(prism(rect(5, 3, 1), 186, { bevel: 0.5 }), m.steel, { at: [x, -84, -93] }));
  for (const side of [-1, 1]) {
    camera.add(knob(m.silver, 13, 10, 90, { at: [side * 29, -92, 35], turn: [0, (side * Math.PI) / 2, 0] }));
  }

  // Rear standard: the frame that takes a back.
  camera.add(
    part(prism(rect(size, size, 9), 26, { bevel: 1.6, holes: [rectHole(126, 126, 4)] }), shell, { at: [0, -6, -88] }),
    part(prism(rect(130, 130, 4), 3, { bevel: 0.6, holes: [rectHole(122, 98, 2)] }), m.black, { at: [0, -6, -90] }),
    part(prism(rect(122, 98, 1), 1, { bevel: 0.1 }), m.groundGlass, { at: [0, -6, -84] }),
  );
  for (const side of [-1, 1]) {
    camera.add(part(prism(rect(17, size - 26, 4), 3, { bevel: 0.8 }), grip, { at: [side * (size / 2 + 0.6), -6, -75], turn: [0, (side * Math.PI) / 2, 0] }));
  }

  // Bellows: alternating folds that taper towards the lens.
  const folds = 16;
  for (let i = 0; i < folds; i++) {
    const t = i / (folds - 1);
    const ridge = i % 2 === 0 ? 5 : -3;
    const width = 136 - 30 * t + ridge;
    camera.add(part(prism(rect(width, width, 6), 5.4, { bevel: 2.2 }), m.blackCanvas, { at: [0, -6 + 4 * t, -63 + i * 5.3] }));
  }

  // Front standard: two uprights, a frame and the lens board.
  const front = place(new Group(), { at: [0, -2, 25] });
  front.add(
    part(prism(rect(124, 124, 8), 10, { bevel: 1.4, holes: [rectHole(96, 96, 3)] }), shell),
    part(prism(rect(99, 99, 3), 6, { bevel: 0.8, holes: [circleHole(31)] }), m.black, { at: [0, 0, 2] }),
    part(turned([[31, 0], [40, 0], [40, 6], [36, 8], [31, 8]], 0.5), m.steel, { at: [0, 0, 6] }),
    part(turned([[0, 0], [31.5, 0], [31.5, 1], [0, 1]], 0.2), m.flock, { at: [0, 0, 3] }),
    part(engrave(textStrokes("VELD", 6, 2.4), 0.7, flat), finish === "silver" ? m.ink : m.white, { at: [-26, 56, 10] }),
    part(engrave(textStrokes("4x5", 4.4, 1.2), 0.55, flat), finish === "silver" ? m.ink : m.white, { at: [40, 56, 10] }),
  );
  for (const side of [-1, 1]) {
    front.add(
      part(prism(rect(9, 92, 3), 6, { bevel: 0.8 }), shell, { at: [side * 66, -38, 1] }),
      knob(m.silver, 9, 8, 64, { at: [side * 70, -30, 4], turn: [0, (side * Math.PI) / 2, 0] }),
    );
    for (const y of [-52, 52]) front.add(screw(m, 2.2, { at: [side * 54, y, 10] }, side + y));
  }
  front.add(part(turned([[0, 0], [4, 0], [4, 1.4], [0, 1.8]], 0.3, 48), m.yellow, { at: [0, 52, 9] }));
  camera.add(front);
  return camera;
}

export interface FieldLensParams {
  focalLength: number;
  maxAperture: string;
  /** Radius of the front cell, mm. */
  cell: number;
  /** How far the front cell stands out of the shutter, mm. */
  reach: number;
}

/** Large-format lens in a shutter on its board, front towards +Z. Units: mm. */
export function createFieldLens(m: Materials, params: FieldLensParams, finish: "black" | "silver" = "black"): Group {
  const { focalLength, maxAperture, cell, reach } = params;
  const shell = m[finish];
  const lens = new Group();
  const glass = cell - 7;

  lens.add(part(prism(rect(96, 96, 6), 7, { bevel: 1.2 }), m.black, { at: [0, 0, -7] }));
  for (const [x, y] of [[-40, -40], [40, -40], [-40, 40], [40, 40]] as const) lens.add(screw(m, 2.4, { at: [x, y, 0] }, x + y));

  // Shutter housing with its speed ring and cocking lever.
  lens.add(
    part(turned([[0, 0], [39, 0], [39, 12], [36, 14], [0, 14]], 0.6), shell),
    part(knurled(40, [2, 9], 150, 0.7), m.black),
    part(turned([[cell + 1, 14], [35, 14], [35, 16.5], [cell + 1, 16.5]], 0.3), m.steel),
    part(prism(rect(5, 19, 2), 3, { bevel: 0.6 }), m.steel, { at: [-36, 24, 10], turn: [0, 0, 0.9] }),
    part(prism(rect(4, 13, 1.6), 3, { bevel: 0.5 }), m.yellow, { at: [37, 20, 6], turn: [0, 0, -1] }),
  );
  ["1", "2", "4", "8", "15", "30", "60", "125", "250"].forEach((speed, i) => {
    const angle = (i - 4) * 0.24;
    lens.add(part(engrave(textStrokes(speed, 2.1), 0.3, nameRing(37.4, 14.1, angle + Math.PI)), m.ink));
  });

  // Front cell.
  const end = 16 + reach;
  lens.add(
    part(turned([[cell - 3, 15], [cell, 15], [cell, end - 3], [cell + 1.5, end - 3], [cell + 1.5, end], [cell - 2.5, end], [cell - 3, end - 2]], 0.4), shell),
    part(knurled(cell + 0.6, [18, Math.max(21, end - 7)], Math.round(cell * 4), 0.55), shell),
    part(turned([[glass, end - 6], [cell - 2.8, end - 1.5], [cell - 2.8, end - 7], [glass, end - 7]], 0.2), m.black),
    part(turned([[0, 14.2], [cell - 3, 14.2], [cell - 3, 15], [0, 15]], 0.05), m.flock),
    part(turned([[0, end - 9], [glass, end - 9], [glass, end - 7.6], [glass * 0.7, end - 5.4], [glass * 0.35, end - 4.4], [0, end - 4]], 1), m.glass),
  );
  const ring = (cell - 2.8 + glass) / 2;
  lens.add(
    part(engrave(textStrokes(`VELD ${focalLength} mm f/${maxAperture}`, 2.3, 0.6), 0.3, nameRing(ring, end - 3.6, 0, 0.7)), m.white),
  );

  // Sync cable socket and a short release arm.
  const arm = new CatmullRomCurve3([new Vector3(30, -28, 8), new Vector3(42, -36, 10), new Vector3(46, -44, 9)]);
  lens.add(part(new TubeGeometry(arm, 24, 2.2, 16), m.steel));
  return lens;
}
