import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

import type { Point } from "./geometry";

/**
 * A single-stroke font like the ones pantograph engravers cut into camera barrels.
 * Glyphs live in a 4x6 box; `~` marks a stroke that is smoothed into a curve.
 */
const GLYPHS: Record<string, string> = {
  A: "0,0 2,6 4,0|0.7,2 3.3,2",
  B: "0,0 0,6|~0,6 3.7,6 3.7,3.2 0,3.2|~0,3.2 4,3.2 4,0 0,0",
  C: "~4,4.8 3.6,6 0,6 0,0 3.6,0 4,1.2",
  D: "0,0 0,6|~0,6 4,6 4,0 0,0",
  E: "3.6,6 0,6 0,0 3.6,0|0,3.1 3,3.1",
  F: "3.6,6 0,6 0,0|0,3.1 3,3.1",
  G: "~4,4.8 3.6,6 0,6 0,0 4,0 4,2.8|4,2.8 2.3,2.8",
  H: "0,0 0,6|4,0 4,6|0,3.1 4,3.1",
  I: "0.6,0 0.6,6",
  K: "0,0 0,6|3.8,6 0,2.4|1.4,3.7 4,0",
  L: "0,6 0,0 3.5,0",
  M: "0,0 0,6 2.2,1.6 4.4,6 4.4,0",
  N: "0,0 0,6 4,0 4,6",
  O: "~2,6 0,6 0,0 4,0 4,6 2,6",
  P: "0,0 0,6|~0,6 4,6 4,2.8 0,2.8",
  R: "0,0 0,6|~0,6 4,6 4,2.9 0,2.9|2,2.9 4,0",
  S: "~3.9,5 3.5,6 0.1,6 0.1,3.1 4,3.1 4,0 0.4,0 0,1",
  T: "0,6 4,6|2,6 2,0",
  U: "~0,6 0,0 4,0 4,6",
  V: "0,6 2,0 4,6",
  W: "0,6 1.2,0 2.4,5 3.6,0 4.8,6",
  X: "0,0 4,6|0,6 4,0",
  Y: "0,6 2,3 4,6|2,3 2,0",
  Z: "0,6 4,6 0,0 4,0",
  "0": "~1.9,6 0,6 0,0 3.8,0 3.8,6 1.9,6",
  "1": "0.4,4.8 1.8,6 1.8,0",
  "2": "~0.1,4.6 0.3,6 3.8,6 3.8,3.6 1.4,1.6 0,0|0,0 3.8,0",
  "3": "~0.2,5 0.5,6 3.6,6 3.6,3.2 1.4,3.2|~1.4,3.2 3.9,3.2 3.9,0 0.3,0 0,1.1",
  "4": "2.9,0 2.9,6 0,1.6 4,1.6",
  "5": "3.5,6 0.5,6 0.2,3.3|~0.2,3.3 1,3.9 3.9,3.9 3.9,0 0.4,0 0,1",
  "6": "~3.4,6 1,5.4 0,3 0,0 3.9,0 3.9,3.6 0.4,3.6 0,2",
  "7": "0,6 3.8,6 1.2,0",
  "8": "~1.9,3.2 0.2,3.2 0.2,6 3.6,6 3.6,3.2 1.9,3.2|~1.9,3.2 0,3.2 0,0 3.8,0 3.8,3.2 1.9,3.2",
  "9": "~0.5,0 2.9,0.6 3.9,3 3.9,6 0,6 0,2.4 3.5,2.4 3.9,4",
  m: "0,0 0,4|~0,2.8 0.4,4 2.2,4 2.2,2.4|2.2,2.4 2.2,0|~2.2,2.8 2.6,4 4.4,4 4.4,2.4|4.4,2.4 4.4,0",
  f: "~0.9,0 0.9,6 2.6,6|0,4 2.3,4",
  t: "~0.9,5.6 0.9,0 2.5,0|0,4 2.3,4",
  x: "0,0 3,4|0,4 3,0",
  "∞": "~3,3 1.4,5 -0.4,5 -0.4,1 1.4,1 3,3 4.6,5 6.4,5 6.4,1 4.6,1 3,3",
  ".": "0.3,0 0.3,0.05",
  ":": "0.3,1.2 0.3,1.25|0.3,4 0.3,4.05",
  "/": "0,-0.4 2.6,6.4",
  "-": "0,2.9 2.4,2.9",
};

const GAP = 1.5;

function smooth(points: Point[], rounds = 3): Point[] {
  let current = points;
  for (let round = 0; round < rounds; round++) {
    const next: Point[] = [];
    current.forEach(([x, y], i) => {
      const after = current[i + 1];
      if (i === 0) next.push([x, y]);
      if (!after) {
        next.push([x, y]);
        return;
      }
      const [qx, qy] = after;
      if (i > 0) next.push([x * 0.75 + qx * 0.25, y * 0.75 + qy * 0.25]);
      if (i + 2 < current.length) next.push([x * 0.25 + qx * 0.75, y * 0.25 + qy * 0.75]);
    });
    current = next;
  }
  return current;
}

function glyphStrokes(char: string): Point[][] {
  const source = GLYPHS[char];
  if (source === undefined) throw new Error(`The engraving font has no glyph for "${char}".`);
  return source.split("|").map((stroke) => {
    const curved = stroke.startsWith("~");
    const points = stroke
      .replace("~", "")
      .split(" ")
      .map((pair): Point => {
        const [x = 0, y = 0] = pair.split(",").map(Number);
        return [x, y];
      });
    return curved ? smooth(points) : points;
  });
}

/** Strokes of a centred line of text; `size` is the cap height in mm. */
export function textStrokes(text: string, size: number, tracking = 0): Point[][] {
  const strokes: Point[][] = [];
  let cursor = 0;
  let width = 0;
  for (const char of text) {
    if (char === " ") {
      cursor += 3 + tracking;
      continue;
    }
    const glyph = glyphStrokes(char);
    const xs = glyph.flat().map(([x]) => x);
    const left = Math.min(...xs);
    for (const stroke of glyph) strokes.push(stroke.map(([x, y]) => [x - left + cursor, y] as const));
    width = cursor + Math.max(...xs) - left;
    cursor = width + GAP + tracking;
  }
  const scale = size / 6;
  return strokes.map((stroke) => stroke.map(([x, y]) => [(x - width / 2) * scale, (y - 3) * scale] as const));
}

/** Maps flat drawing coordinates in mm onto a surface. */
export type Surface = (x: number, y: number) => Vector3;

const LIFT = 0.03;

export const flat: Surface = (x, y) => new Vector3(x, y, LIFT);

/** Text wrapped around a cylinder on Z, centred on the +Y direction, read with +Z downwards. */
export const barrel =
  (radius: number, z: number, angle = 0): Surface =>
  (x, y) => {
    const a = Math.PI / 2 - angle - x / radius;
    return new Vector3((radius + LIFT) * Math.cos(a), (radius + LIFT) * Math.sin(a), z - y);
  };

/** Text along a circle on a cone facing +Z; `slope` is dz/dr of that cone. */
export const nameRing =
  (radius: number, z: number, angle = 0, slope = 0): Surface =>
  (x, y) => {
    const a = Math.PI / 2 - angle - x / radius;
    return new Vector3((radius + y) * Math.cos(a), (radius + y) * Math.sin(a), z + y * slope + LIFT);
  };

/** Paint-filled grooves: ribbons of constant width with round caps. */
export function engrave(strokes: readonly Point[][], weight: number, surface: Surface): BufferGeometry {
  const positions: number[] = [];
  const push = (x: number, y: number) => positions.push(...surface(x, y).toArray());
  const half = weight / 2;
  for (const stroke of strokes) {
    stroke.forEach(([x, y], i) => {
      for (let k = 0; k < 10; k++) {
        const [a, b] = [(k / 10) * Math.PI * 2, ((k + 1) / 10) * Math.PI * 2];
        push(x, y);
        push(x + half * Math.cos(a), y + half * Math.sin(a));
        push(x + half * Math.cos(b), y + half * Math.sin(b));
      }
      const next = stroke[i + 1];
      if (!next) return;
      const [dx, dy] = [next[0] - x, next[1] - y];
      const length = Math.hypot(dx, dy);
      if (length < 1e-6) return;
      const [nx, ny] = [(-dy / length) * half, (dx / length) * half];
      const pieces = Math.ceil(length / 0.8);
      for (let k = 0; k < pieces; k++) {
        const [s, t] = [k / pieces, (k + 1) / pieces];
        const [ax, ay, bx, by] = [x + dx * s, y + dy * s, x + dx * t, y + dy * t];
        push(ax - nx, ay - ny);
        push(bx - nx, by - ny);
        push(bx + nx, by + ny);
        push(ax - nx, ay - ny);
        push(bx + nx, by + ny);
        push(ax + nx, ay + ny);
      }
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}
