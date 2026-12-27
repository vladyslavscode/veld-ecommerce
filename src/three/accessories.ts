import { CatmullRomCurve3, Group, TorusGeometry, TubeGeometry, Vector3, type Material } from "three";

import { knob, part, place, screw } from "./assembly";
import { barrel, engrave, flat, textStrokes } from "./engraving";
import { knurled, prism, rect, turned, type Corner } from "./geometry";
import type { Materials } from "./materials";

const UP = -Math.PI / 2;

const curve = (points: readonly (readonly [number, number, number])[]) =>
  new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), false, "centripetal");

/** A flat band following `path`: a tube squashed to the thickness of leather. */
function band(path: CatmullRomCurve3, width: number, thickness: number, material: Material): Group {
  const group = new Group();
  const mesh = part(new TubeGeometry(path, 600, width / 2, 24), material);
  mesh.scale.y = thickness / width;
  group.add(mesh);
  return group;
}

/** Camera strap laid out in a loose loop. Units: mm. */
export function createStrap(m: Materials, leather: Material): Group {
  const strap = new Group();
  const path = curve([
    [-92, 0, 74], [-30, 0, 92], [52, 0, 72], [96, 0, 18], [70, 0, -46], [6, 0, -62], [-52, 0, -36],
    [-48, 2, 14], [4, 4, 30], [44, 6, 8], [36, 6, -22],
  ]);
  strap.add(band(path, 22, 4, leather));
  for (const t of [0, 1]) {
    const at = path.getPointAt(t);
    const tangent = path.getTangentAt(t).multiplyScalar(t === 0 ? -1 : 1);
    const angle = Math.atan2(tangent.x, tangent.z);
    const end = place(new Group(), { at: [at.x, at.y, at.z], turn: [0, angle, 0] });
    end.add(
      part(prism(rect(26, 20, 6), 6, { bevel: 1.4 }), leather, { at: [0, -3, 2], turn: [UP, 0, 0] }),
      part(new TorusGeometry(10, 1.6, 24, 96), m.steel, { at: [0, 0, 20], turn: [UP, 0, 0] }),
      screw(m, 3, { at: [0, 3.2, -2], turn: [UP, 0, 0] }, 0.6),
    );
    strap.add(end);
  }
  // Shoulder pad.
  const pad = curve([[-44, 2, 90], [-2, 2, 90], [40, 2, 78]]);
  strap.add(band(pad, 36, 6, leather));
  return strap;
}

/** Cable release: plunger, coiled sleeve and threaded tip. Units: mm. */
export function createCableRelease(m: Materials): Group {
  const release = new Group();
  const points: [number, number, number][] = [[-70, 6, 44]];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 3.4 + Math.PI / 2;
    const r = 52 - i * 0.55;
    points.push([Math.cos(a) * r, 3 + i * 0.16, Math.sin(a) * r * 0.8]);
  }
  points.push([46, 8, 42], [76, 8, 46]);
  const path = curve(points);
  release.add(part(new TubeGeometry(path, 900, 3, 20), m.blackCanvas));

  const head = (t: number, sign: number) => {
    const at = path.getPointAt(t);
    const tangent = path.getTangentAt(t).multiplyScalar(sign);
    return place(new Group(), { at: [at.x, at.y, at.z], turn: [0, Math.atan2(tangent.x, tangent.z), 0] });
  };
  const plunger = head(0, -1);
  plunger.add(
    part(turned([[0, -2], [7, -2], [7, 24], [0, 24]], 1), m.silver),
    part(knurled(7.4, [3, 18], 44, 0.5), m.silver),
    part(turned([[0, 24], [3, 24], [3, 33], [0, 33]], 0.6, 64), m.steel),
    part(turned([[0, 33], [8.5, 33], [8.5, 37], [0, 38]], 1.2), m.black),
  );
  const tip = head(1, 1);
  const thread: Corner[] = [[0, -2], [5.5, -2], [5.5, 12]];
  for (let i = 0; i < 5; i++) thread.push([3.6, 13 + i * 2], [3, 14 + i * 2]);
  thread.push([0, 24]);
  tip.add(part(turned(thread, 0.2), m.steel), part(knurled(5.9, [1, 9], 36, 0.45), m.steel));
  release.add(plunger, tip);
  return release;
}

/** Push-on lens hood, opening towards +Z. Units: mm. */
export function createLensHood(m: Materials): Group {
  const hood = new Group();
  hood.add(
    part(turned([[33, 0], [36, 0], [36, 10], [44, 40], [44, 46], [42.4, 46], [41.6, 40], [33.6, 11], [33, 10]], 0.6), m.black),
    part(knurled(36.6, [1.5, 9], 130, 0.6), m.black),
    part(turned([[41.6, 45.4], [44.2, 45.4], [44.2, 46.4], [41.6, 46.4]], 0.3), m.silver),
    part(engrave(textStrokes("VELD", 4.4, 2), 0.6, barrel(40.85, 25, 0.95)), m.white),
  );
  return hood;
}

/** Screw-in yellow filter facing +Z. Units: mm. */
export function createFilter(m: Materials): Group {
  const filter = new Group();
  const thread: Corner[] = [[30, -5], [33, -5]];
  for (let i = 0; i < 4; i++) thread.push([34, -4.4 + i], [33.4, -3.9 + i]);
  thread.push([37, 0], [37, 5], [31, 5], [30, 4]);
  filter.add(
    part(turned(thread, 0.25), m.black),
    part(knurled(37.6, [0.5, 4.4], 150, 0.6), m.black),
    part(turned([[0, -1], [30.5, -1], [30.5, 1.2], [0, 1.2]], 0.2), m.filterGlass),
    part(engrave(textStrokes("VELD Y2", 2.6, 0.8), 0.34, flat), m.white, { at: [0, 33.6, 5] }),
  );
  return filter;
}

/** Waxed canvas field case with leather straps, front towards +Z. Units: mm. */
export function createCase(m: Materials, canvas: Material): Group {
  const bag = new Group();
  bag.add(
    part(prism(rect(230, 150, 26), 96, { bevel: 10 }), canvas, { at: [0, 0, -48] }),
    // Flap over the top and down the front.
    part(prism(rect(238, 104, 24), 14, { bevel: 6 }), canvas, { at: [0, 68, 0], turn: [UP, 0, 0] }),
    part(prism(rect(236, 74, 18), 7, { bevel: 3 }), canvas, { at: [0, 41, 47] }),
    part(prism(rect(150, 46, 12), 6, { bevel: 2.4 }), canvas, { at: [0, -36, 48] }),
  );
  for (const x of [-64, 64]) {
    bag.add(
      part(prism(rect(20, 100, 5), 3, { bevel: 1 }), m.tanLeather, { at: [x, 30, 54] }),
      part(prism(rect(28, 22, 4), 3, { bevel: 0.8, holes: [[[-8, -5], [8, -5], [8, 5], [-8, 5]]] }), m.brass, { at: [x, -12, 56] }),
      part(prism(rect(4, 18, 1.6), 3, { bevel: 0.6 }), m.brass, { at: [x, -12, 57] }),
    );
  }
  const handle = curve([[-58, 80, 0], [-36, 108, 0], [0, 116, 0], [36, 108, 0], [58, 80, 0]]);
  bag.add(part(new TubeGeometry(handle, 120, 7, 28), m.tanLeather));
  for (const side of [-1, 1]) bag.add(knob(m.brass, 8, 5, 48, { at: [side * 116, 30, 0], turn: [0, (side * Math.PI) / 2, 0] }));
  return bag;
}
