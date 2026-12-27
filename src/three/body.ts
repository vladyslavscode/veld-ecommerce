import { Group } from "three";

import { knob, part, place, screw, V1_MOUNT } from "./assembly";
import { barrel, engrave, flat, textStrokes } from "./engraving";
import { circleHole, prism, rect, rectHole, sector, turned } from "./geometry";
import type { Materials } from "./materials";

export interface BodyParams {
  width: number;
  height: number;
  depth: number;
  name: string;
  format: string;
  /** Focusing screen, mm. */
  screen: readonly [width: number, depth: number];
  /** Shutter speeds around the dial. */
  speeds: readonly string[];
}

export const BODY_69: BodyParams = {
  width: 116,
  height: 98,
  depth: 62,
  name: "VELD",
  format: "6x9",
  screen: [54, 50],
  speeds: ["B", "1", "2", "4", "8", "15", "30", "60", "125", "250", "500"],
};

export const BODY_66: BodyParams = { ...BODY_69, width: 98, format: "6x6", screen: [40, 46] };

const UP = -Math.PI / 2;

/** Camera body, centred on the origin, lens axis along +Z. Units: mm. */
export function createBody(m: Materials, params: BodyParams = BODY_69, shell = m.silver): Group {
  const { width, height, depth, name, format, screen, speeds } = params;
  // Engraving has to stand out from the finish it is cut into.
  const mark = shell === m.black ? m.white : m.ink;
  const body = new Group();
  const front = depth / 2;
  const top = height / 2;
  const axisY = -5;
  const { throat, flange, lugs } = V1_MOUNT;

  body.add(
    part(prism(rect(width, height, 8), depth, { bevel: 1.6, holes: [circleHole(throat + 2, 0, axisY)] }), shell, {
      at: [0, 0, -front],
    }),
  );

  // Leatherette inlays, slightly proud of the metal.
  const inlay = height - 22;
  const inlayY = -5;
  body.add(
    part(prism(rect(width - 7, inlay, 4.5), 1.1, { bevel: 0.45, holes: [circleHole(throat + 4, 0, axisY - inlayY)] }), m.leather, {
      at: [0, inlayY, front - 0.2],
    }),
  );
  for (const side of [-1, 1]) {
    body.add(
      part(prism(rect(depth - 11, inlay, 4), 1.1, { bevel: 0.45 }), m.leather, {
        at: [side * (width / 2 - 0.2), inlayY, 0],
        turn: [0, (side * Math.PI) / 2, 0],
      }),
    );
  }

  // Lens mount: black turret, steel bayonet, dark throat with light baffles.
  const mount = place(new Group(), { at: [0, axisY, front] });
  mount.add(
    part(turned([[throat + 1, 0], [flange + 3.4, 0], [flange + 3.4, 2.4], [flange + 1.8, 4.2], [throat + 1, 4.2]], 0.5), m.enamel),
    part(turned([[throat, 1], [flange, 1], [flange, 5.6], [throat, 5.6]], 0.45), m.steel),
    part(turned([[throat + 1.6, 5], [throat + 3.2, 5], [throat + 3.2, 5.75], [throat + 1.6, 5.75]], 0.2), m.steel),
  );
  for (let i = 0; i < lugs; i++) {
    const middle = Math.PI / 2 + (i * 2 * Math.PI) / lugs + Math.PI / 3;
    mount.add(part(prism(sector(throat - 3.2, throat + 0.4, middle - 0.42, middle + 0.42), 1.6, { bevel: 0.2 }), m.steel, { at: [0, 0, 2.6] }));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    mount.add(screw(m, 1.55, { at: [37.4 * Math.cos(a), 37.4 * Math.sin(a), 5.6] }, 0.4 + i * 1.3));
  }
  mount.add(part(turned([[0, 0], [1.5, 0], [1.5, 0.35], [0, 0.45]], 0.1, 32), m.yellow, { at: [0, 37.4, 5.5] }));

  const baffle: [number, number][] = [[throat + 1.8, 2]];
  for (let i = 0; i < 5; i++) baffle.push([throat - 0.2, 0.6 - i * 3.6], [throat - 2.2, -1.4 - i * 3.6]);
  baffle.push([throat + 1.8, -19]);
  mount.add(part(turned([...baffle].reverse(), 0.12), m.flock));

  // Focal-plane shutter: closed curtain of thin blades behind the film gate.
  mount.add(part(prism(rect(80, 80, 2), 1.5, { bevel: 0.2, holes: [rectHole(53, 40, 1.5)] }), m.black, { at: [0, 0, -18.6] }));
  for (let i = 0; i < 5; i++) {
    mount.add(part(prism(rect(62, 11, 0.4), 0.35, { bevel: 0.1 }), m.silver, { at: [0, -19 + i * 9.4, -20.4 + i * 0.12], turn: [-0.03, 0, 0] }));
  }

  body.add(mount);

  // Lens release beside the mount.
  mount.add(
    part(turned([[0, 0], [5.4, 0], [5.4, 2], [0, 2]], 0.4, 64), m.steel, { at: [8 - width / 2, -30, 0.7] }),
    part(turned([[0, 0], [4, 0], [4, 5.2], [0, 5.6]], 0.7, 64), m.black, { at: [8 - width / 2, -30, 0.7] }),
  );

  body.add(
    part(engrave(textStrokes(name, 5, 2.4), 0.62, flat), mark, { at: [-width / 2 + 24, top - 6.4, front] }),
    part(engrave(textStrokes(format, 3.4, 1), 0.42, flat), mark, { at: [width / 2 - 14, top - 6.4, front] }),
  );

  // Top deck.
  const deck = place(new Group(), { at: [0, top, 0], turn: [UP, 0, 0] });
  body.add(deck);
  deck.add(
    part(prism(rect(screen[0] + 9, screen[1] + 6, 3), 3.4, { bevel: 0.6, holes: [rectHole(...screen, 1.5)] }), m.black, { at: [0, 0, -0.2] }),
    part(prism(rect(screen[0], screen[1], 1), 0.8, { bevel: 0.1 }), m.groundGlass, { at: [0, 0, 0.6] }),
  );
  const [gx, gy] = [screen[0] / 2, screen[1] / 2];
  const grid = [-1, 1].flatMap((s) => [
    [[(s * gx) / 3, -gy], [(s * gx) / 3, gy]] as [number, number][],
    [[-gx, (s * gy) / 3], [gx, (s * gy) / 3]] as [number, number][],
  ]);
  deck.add(part(engrave(grid, 0.16, flat), m.ink, { at: [0, 0, 1.4] }));

  const dialX = -width / 2 + 14.5;
  deck.add(
    part(turned([[0, 0], [11.4, 0], [11.4, 1.2], [0, 1.2]], 0.3), m.black, { at: [dialX, -8, 0] }),
    knob(shell, 10.4, 7.6, 84, { at: [dialX, -8, 1] }),
    part(turned([[0, 0], [4, 0], [4, 0.9], [0, 0.9]], 0.25, 64), m.steel, { at: [dialX, -8, 8.4] }),
    part(engrave([[[0, 0], [0, 0.05]]], 1.3, flat), m.yellow, { at: [dialX, -22, 0] }),
  );
  speeds.forEach((speed, i) => {
    const angle = (i / speeds.length) * Math.PI * 2;
    const label = engrave(textStrokes(speed, 1.35), 0.22, flat);
    deck.add(
      part(label, mark, {
        at: [dialX + 8.2 * Math.sin(angle), -8 - 8.2 * Math.cos(angle), 8.6],
        turn: [0, 0, angle],
      }),
    );
  });

  const releaseX = width / 2 - 14.5;
  deck.add(
    part(turned([[0, 0], [8.2, 0], [8.2, 2], [6.8, 3.2], [0, 3.2]], 0.4, 96), shell, { at: [releaseX, -12, 0] }),
    part(turned([[0, 2], [5, 2], [5, 5.6], [3.6, 5.9], [1.5, 5.5], [1.4, 4.2], [0, 4.2]], 0.4, 96), m.steel, { at: [releaseX, -12, 0] }),
    // Frame counter under a domed window.
    part(turned([[4.6, 0], [6.2, 0], [6.2, 1.2], [4.6, 1.2]], 0.3, 96), m.steel, { at: [releaseX, 13, 0] }),
    part(turned([[0, 0], [4.8, 0], [4.8, 0.5], [0, 0.5]], 0.1, 64), m.enamel, { at: [releaseX, 13, 0.1] }),
    part(engrave(textStrokes("8", 4), 0.55, flat), m.white, { at: [releaseX, 13, 0.62] }),
  );

  // Strap studs and the wind knob on the right flank.
  for (const side of [-1, 1]) {
    body.add(
      part(turned([[0, 0], [5.2, 0], [5.2, 1.3], [2.4, 1.8], [2.4, 4], [4, 4.6], [4, 6], [0, 6.4]], 0.3, 72), m.steel, {
        at: [side * (width / 2 + 0.6), top - 24, -8],
        turn: [0, (side * Math.PI) / 2, 0],
      }),
    );
  }
  const wind = place(new Group(), { at: [width / 2 + 0.8, -14, 2], turn: [0, Math.PI / 2, 0] });
  wind.add(
    part(turned([[0, 0], [18, 0], [18, 1.6], [0, 1.6]], 0.4), shell),
    knob(m.black, 16.4, 11, 120, { at: [0, 0, 1.6] }),
    part(turned([[0, 0], [12.6, 0], [12.6, 0.7], [0, 0.7]], 0.2), m.silver, { at: [0, 0, 12.4] }),
    part(engrave(textStrokes("120", 3.2), 0.4, flat), m.ink, { at: [0, 0, 13.1] }),
    part(engrave([[[0, -1.6], [0, 1.6]]], 0.6, barrel(18, 0.8, 0)), m.yellow),
  );
  body.add(wind);
  return body;
}
