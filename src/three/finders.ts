// The four viewfinders, eyepiece or rear side towards -Z.
import { Group, type Material } from "three";

import { part, place, screw } from "./assembly";
import { engrave, flat, textStrokes } from "./engraving";
import { circleHole, fluted, prism, rect, rectHole, turned, type Corner } from "./geometry";
import type { Materials } from "./materials";

const UP = -Math.PI / 2;

/** The dovetail plate every finder sits on: 66 x 62 mm, its top at y = 0. */
function foot(m: Materials, shell: Material): Group {
  const group = new Group();
  group.add(
    part(prism(rect(66, 62, 4), 6, { bevel: 1 }), shell, { at: [0, -6, 0], turn: [UP, 0, 0] }),
    part(prism(rect(58, 54, 2), 2.4, { bevel: 0.4 }), m.steel, { at: [0, -8, 0], turn: [UP, 0, 0] }),
  );
  return group;
}

/** A tapered rectangular hood, built from thin slices so every wall stays solid. */
function hood(material: Material, from: readonly [number, number], to: readonly [number, number], height: number): Group {
  const group = new Group();
  const slices = 40;
  for (let i = 0; i < slices; i++) {
    const t = i / (slices - 1);
    const width = from[0] + (to[0] - from[0]) * t;
    const depth = from[1] + (to[1] - from[1]) * t;
    group.add(
      part(prism(rect(width, depth, 3), height / slices + 0.35, { bevel: 0.15, holes: [rectHole(width - 3.6, depth - 3.6, 2)] }), material, {
        at: [0, (height * i) / slices, 0],
        turn: [UP, 0, 0],
      }),
    );
  }
  return group;
}

export function createWaistLevelFinder(m: Materials, shell: Material): Group {
  const finder = foot(m, shell);
  finder.add(
    hood(m.black, [58, 54], [66, 62], 40),
    part(prism(rect(50, 46, 1), 1, { bevel: 0.1 }), m.groundGlass, { at: [0, 0.6, 0], turn: [UP, 0, 0] }),
    // Magnifier on its arm, folded up.
    part(prism(rect(28, 28, 13), 2.4, { bevel: 0.6, holes: [circleHole(10.5)] }), shell, { at: [0, 46, -30], turn: [-0.35, 0, 0] }),
    part(turned([[0, 0], [10.6, 0], [10.6, 0.8], [0, 1.6]], 0.3), m.glass, { at: [0, 46, -29.4], turn: [-0.35, 0, 0] }),
  );
  // Hinge posts that carry the magnifier above the rim.
  for (const x of [-12, 12]) finder.add(part(prism(rect(3.4, 16, 1.2), 2.4, { bevel: 0.5 }), shell, { at: [x, 39, -30.6], turn: [-0.2, 0, 0] }));
  for (const side of [-1, 1]) finder.add(screw(m, 2.6, { at: [side * 30.6, 6, 0], turn: [0, (side * Math.PI) / 2, 0] }, side));
  return finder;
}

export function createPrismFinder(m: Materials, shell: Material): Group {
  const finder = foot(m, shell);
  // Side profile of the pentaprism housing: x runs to the front, y up.
  const profile: Corner[] = [
    [-30, 0, 2],
    [30, 0, 2],
    [33, 20, 6],
    [8, 52, 8],
    [-14, 52, 6],
    [-30, 34, 8],
  ];
  const mark = shell === m.black ? m.white : m.ink;
  finder.add(part(prism(profile, 58, { bevel: 2 }), shell, { at: [29, 0, 0], turn: [0, UP, 0] }));
  for (const side of [-1, 1]) {
    finder.add(part(prism(rect(40, 18, 5), 1.2, { bevel: 0.5 }), m.leather, { at: [side * 29, 16, 0], turn: [0, (side * Math.PI) / 2, 0] }));
  }
  const eyepiece = place(new Group(), { at: [0, 26, -30], turn: [0.3, Math.PI, 0] });
  eyepiece.add(
    part(turned([[8, 0], [15, 0], [15, 9], [8, 9]], 0.8), m.black),
    part(fluted(15.6, [1.5, 7.5], 36, 1), m.black),
    part(turned([[0, 4], [8.2, 4], [8.2, 5], [0, 6]], 0.3), m.glass),
  );
  finder.add(eyepiece, part(engrave(textStrokes("VELD", 5, 2.2), 0.65, flat), mark, { at: [0, 13, 31.95], turn: [0.149, 0, 0] }));
  return finder;
}

export function createWideFrameFinder(m: Materials, shell: Material): Group {
  const finder = foot(m, shell);
  finder.add(
    part(prism(rect(92, 66, 5), 3.4, { bevel: 1, holes: [rectHole(82, 56, 3)] }), shell, { at: [0, 39, 27] }),
    part(prism(rect(82, 56, 3), 0.5, { bevel: 0.1, holes: [rectHole(72, 46, 2)] }), m.yellow, { at: [0, 39, 27.4] }),
    part(prism(rect(12, 16, 2), 3, { bevel: 0.6 }), shell, { at: [0, 4, 27] }),
    part(prism(rect(9, 32, 3), 3, { bevel: 0.8 }), shell, { at: [0, 14, -28] }),
    part(prism(rect(20, 20, 9.5), 3, { bevel: 0.8, holes: [circleHole(3.4)] }), shell, { at: [0, 36, -28] }),
  );
  return finder;
}

export function createGroundGlassHood(m: Materials, walls: Material): Group {
  const finder = foot(m, m.black);
  finder.add(
    part(prism(rect(58, 54, 3), 1, { bevel: 0.1 }), m.groundGlass, { at: [0, 0.6, 0], turn: [UP, 0, 0] }),
    hood(walls, [62, 58], [40, 38], 54),
    part(turned([[11, 0], [19, 0], [19, 8], [17, 11], [11, 11]], 0.8), m.black, { at: [0, 53, 0], turn: [UP, 0, 0] }),
    part(turned([[0, 6], [11.2, 6], [11.2, 7], [0, 9]], 0.3), m.glass, { at: [0, 53, 0], turn: [UP, 0, 0] }),
  );
  return finder;
}
