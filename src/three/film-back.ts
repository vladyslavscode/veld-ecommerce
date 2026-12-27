import { Group } from "three";

import { knob, part, place, screw } from "./assembly";
import { engrave, flat, textStrokes } from "./engraving";
import { prism, rect, rectHole, turned, type Corner } from "./geometry";
import type { Materials } from "./materials";

export interface FilmBackParams {
  width: number;
  height: number;
  depth: number;
  format: string;
  film: string;
  frames: number;
}

export const BACK_66: FilmBackParams = { width: 98, height: 98, depth: 44, format: "6x6", film: "120", frames: 12 };
export const BACK_69_LONG: FilmBackParams = { width: 116, height: 98, depth: 56, format: "6x9", film: "220", frames: 16 };

export const BACK_69: FilmBackParams = { width: 116, height: 98, depth: 44, format: "6x9", film: "120", frames: 8 };

const UP = -Math.PI / 2;

/** Roll-film back. The film gate faces +Z, the rounded rear faces -Z. Units: mm. */
export function createFilmBack(m: Materials, params: FilmBackParams = BACK_69, shell = m.silver): Group {
  const { width, height, depth, format, film, frames } = params;
  const mark = shell === m.black ? m.white : m.ink;
  const back = new Group();
  const [w, top] = [width / 2, height / 2];

  // Drawn from above: x to the right, y towards the rear.
  const footprint = (inset: number, start: number): Corner[] => [
    [-w + inset, start, 2.6],
    [w - inset, start, 2.6],
    [w - inset, depth - inset, 17 - inset],
    [-w + inset, depth - inset, 17 - inset],
  ];
  const upright = (y: number) => ({ at: [0, y, 0], turn: [UP, 0, 0] }) as const;
  const cap = 11;
  back.add(
    part(prism(footprint(0, 0), cap, { bevel: 1.5 }), shell, upright(top - cap)),
    part(prism(footprint(0, 0), cap, { bevel: 1.5 }), shell, upright(-top)),
    part(prism(footprint(0.9, 0.4), height - 2 * cap + 2, { bevel: 0.2 }), m.black, upright(-top + cap - 1)),
    part(prism(footprint(-0.2, 8), height - 2 * cap - 1.2, { bevel: 0.5 }), m.leather, upright(-top + cap + 0.6)),
  );

  // Adapter plate, dark slide and its folded handle.
  back.add(
    part(prism(rect(width - 3, height - 3, 5), 3.2, { bevel: 0.5, holes: [rectHole(format === "6x6" ? 56 : 84, 56, 1)] }), m.black, { at: [0, 0, -0.4] }),
    part(prism(rect(width + 4, 64, 1.5), 0.9, { bevel: 0.2 }), m.steel, { at: [-5, 0, 0.6] }),
    part(prism(rect(9, 40, 3.5), 2.6, { bevel: 0.8, holes: [rectHole(3.4, 27, 1.6)] }), m.steel, { at: [-w - 9, 0, -0.2] }),
  );

  // Memo frame on the rear, holding a film box flap.
  const memo = place(new Group(), { at: [-14, 3, -depth - 0.1], turn: [0, Math.PI, 0] });
  memo.add(
    part(prism(rect(50, 40, 2.4), 1.5, { bevel: 0.4, holes: [rectHole(43, 33, 1)] }), m.steel),
    part(prism(rect(44, 34, 1), 0.7, { bevel: 0.1 }), m.white),
    part(prism(rect(43, 9, 0.4), 0.1, { bevel: 0.02 }), m.yellow, { at: [0, 12, 0.7] }),
    part(engrave(textStrokes(format, 8, 1), 0.95, flat), m.ink, { at: [-6.5, -0.4, 0.7] }),
    part(engrave(textStrokes(`${film} ROLL FILM`, 2.3, 0.7), 0.3, flat), m.ink, { at: [-4.6, -10.6, 0.7] }),
    part(engrave(textStrokes("VELD", 3.6, 1.6), 0.5, flat), m.ink, { at: [-10.6, 12, 0.82] }),
  );
  back.add(memo);

  // Frame counter window.
  const counter = place(new Group(), { at: [32, 16, -depth - 0.1], turn: [0, Math.PI, 0] });
  counter.add(
    part(turned([[7, 0], [9.4, 0], [9.4, 1.8], [7, 1.8]], 0.4, 96), m.steel),
    part(turned([[0, 0], [7.2, 0], [7.2, 0.8], [0, 0.8]], 0.1, 96), m.enamel),
    part(engrave(textStrokes(String(frames), 6), 0.8, flat), m.white, { at: [0, 0, 0.8] }),
  );
  back.add(counter);

  // Latch for the film insert.
  const latch = place(new Group(), { at: [32, -16, -depth - 0.1], turn: [0, Math.PI, 0] });
  latch.add(
    part(turned([[0, 0], [9.4, 0], [9.4, 1.5], [0, 1.5]], 0.4, 96), shell),
    part(prism(rect(16, 4.4, 2), 4.2, { bevel: 0.8 }), m.steel, { at: [0, 0, 1.2], turn: [0, 0, 0.5] }),
    part(engrave([[[0, -0.03], [0, 0.03]]], 1.6, flat), m.yellow, { at: [0, 7, 1.5] }),
  );
  back.add(latch);

  // Winding crank on top.
  const deck = place(new Group(), { at: [0, top, 0], turn: [UP, 0, 0] });
  const crank = place(new Group(), { at: [w - 21, depth / 2 + 1, 0] });
  crank.add(
    part(turned([[0, 0], [15, 0], [15, 1.4], [0, 1.4]], 0.4), m.black),
    knob(shell, 13.4, 7, 104, { at: [0, 0, 1.4] }),
    part(prism(rect(25, 6.4, 3), 2.4, { bevel: 0.6 }), m.steel, { at: [-5.5, 0, 8.6], turn: [0, 0, 0] }),
    part(turned([[0, 0], [3.4, 0], [3.8, 5.6], [2.8, 6.6], [0, 6.8]], 0.5, 72), m.black, { at: [-14, 0, 11] }),
    screw(m, 2, { at: [4, 0, 11] }, 0.9),
  );
  deck.add(
    crank,
    part(engrave(textStrokes(`${format}  ${film}`, 4.2, 1.2), 0.5, flat), mark, { at: [-w + 28, depth / 2, 0], turn: [0, 0, Math.PI] }),
  );
  for (const x of [-w + 7, w - 5.5]) deck.add(screw(m, 1.7, { at: [x, 7, 0] }, 0.7 + x));
  back.add(deck);
  return back;
}
