// 4x5 backs: the sheet film holder and the instant pack back.
import { Group } from "three";

import { knob, part, screw } from "./assembly";
import { engrave, flat, textStrokes } from "./engraving";
import { prism, rect, rectHole, turned } from "./geometry";
import type { Materials } from "./materials";

/** Double-sided sheet film holder, label side towards +Z. Units: mm. */
export function createSheetHolder(m: Materials): Group {
  const holder = new Group();
  holder.add(
    part(prism(rect(122, 164, 6), 12, { bevel: 1.2, holes: [rectHole(100, 124, 2, 0, -4)] }), m.black),
    // The dark slide inside, drawn up a little to show its handle.
    part(prism(rect(104, 134, 2), 2, { bevel: 0.3 }), m.enamel, { at: [0, 6, 7] }),
    part(prism(rect(110, 14, 3), 7, { bevel: 1 }), m.steel, { at: [0, 87, 3] }),
    part(prism(rect(98, 4, 1.4), 1, { bevel: 0.3 }), m.white, { at: [0, 87, 10] }),
    part(prism(rect(122, 8, 2), 4, { bevel: 0.8 }), m.steel, { at: [0, -74, 11] }),
    part(prism(rect(52, 30, 2), 0.8, { bevel: 0.2 }), m.white, { at: [0, 24, 9] }),
    part(prism(rect(52, 8, 0.4), 0.2, { bevel: 0.05 }), m.yellow, { at: [0, 35, 9.8] }),
    part(engrave(textStrokes("4x5", 11, 1.4), 1.2, flat), m.ink, { at: [0, 20, 9.9] }),
    part(engrave(textStrokes("VELD", 4, 1.8), 0.55, flat), m.ink, { at: [0, 35, 10.1] }),
  );
  for (const x of [-55, 55]) {
    for (const y of [-64, 70]) holder.add(screw(m, 2, { at: [x, y, 12] }, x + y));
  }
  return holder;
}

/** Instant pack back with its roller head at the top, rear towards +Z. Units: mm. */
export function createInstantBack(m: Materials): Group {
  const back = new Group();
  back.add(
    part(prism(rect(134, 150, 9), 28, { bevel: 2 }), m.black),
    part(prism(rect(118, 112, 6), 3, { bevel: 1 }), m.blackLeather, { at: [0, -12, 27] }),
    // Roller head with the slot the print leaves through.
    part(prism(rect(140, 30, 7), 38, { bevel: 2 }), m.silver, { at: [0, 66, -2] }),
    part(prism(rect(112, 7, 3), 2, { bevel: 0.5 }), m.flock, { at: [0, 74, 35.5] }),
    part(prism(rect(30, 16, 4), 3, { bevel: 0.8 }), m.yellow, { at: [0, -74, 26] }),
    part(prism(rect(58, 36, 3), 1.4, { bevel: 0.3 }), m.white, { at: [0, -12, 29.6] }),
    part(engrave(textStrokes("4x5", 12, 1.4), 1.3, flat), m.ink, { at: [0, -7, 31] }),
    part(engrave(textStrokes("INSTANT", 4.6, 1.4), 0.6, flat), m.ink, { at: [0, -23, 31] }),
    part(engrave(textStrokes("VELD", 5, 2.4), 0.65, flat), m.ink, { at: [0, 60, 36] }),
    part(turned([[0, 0], [7, 0], [7, 2], [0, 2]], 0.4, 72), m.steel, { at: [50, 60, 36] }),
  );
  for (const side of [-1, 1]) {
    back.add(knob(m.silver, 11, 8, 72, { at: [side * 70, 66, 16], turn: [0, (side * Math.PI) / 2, 0] }));
  }
  return back;
}
