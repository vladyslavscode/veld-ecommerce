import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";

/** `[x, y, radius?]`: a polygon corner, optionally filleted. Lengths are millimetres. */
export type Corner = readonly [x: number, y: number, radius?: number];
export type Point = readonly [x: number, y: number];

/** An outline point with its exact outward normal, so flat faces stay flat. */
interface EdgePoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

/** Collects vertices and builds one indexed geometry with normals, UVs in mm and tangents. */
class MeshBuilder {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly tangent: number[] = [];
  private readonly index: number[] = [];

  vertex(p: readonly number[], n: readonly number[], uv: Point, t: readonly number[]): number {
    this.position.push(...p);
    this.normal.push(...n);
    this.uv.push(...uv);
    this.tangent.push(...t);
    return this.position.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.position, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute("tangent", new Float32BufferAttribute(this.tangent, 4));
    geometry.setIndex(this.index);
    return geometry;
  }
}

function at<T>(items: readonly T[], index: number): T {
  const item = items[((index % items.length) + items.length) % items.length];
  if (item === undefined) throw new Error("Empty outline.");
  return item;
}

/** Rounds the corners of a closed counter-clockwise polygon. */
function filletOutline(corners: readonly Corner[], defaultRadius: number, steps: number): EdgePoint[] {
  const points: EdgePoint[] = [];
  corners.forEach(([x, y, radius = defaultRadius], i) => {
    const [px, py] = at(corners, i - 1);
    const [qx, qy] = at(corners, i + 1);
    const inLength = Math.hypot(x - px, y - py);
    const outLength = Math.hypot(qx - x, qy - y);
    const [ax, ay] = [(x - px) / inLength, (y - py) / inLength];
    const [bx, by] = [(qx - x) / outLength, (qy - y) / outLength];
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    const half = Math.tan(Math.abs(turn) / 2);
    const trim = Math.min(radius * half, inLength * 0.49, outLength * 0.49);
    if (trim < 1e-4 || Math.abs(turn) < 1e-3) {
      points.push({ x, y, nx: ay, ny: -ax }, { x, y, nx: by, ny: -bx });
      return;
    }
    const r = trim / half;
    const side = Math.sign(turn);
    const cx = x - ax * trim - side * ay * r;
    const cy = y - ay * trim + side * ax * r;
    for (let k = 0; k <= steps; k++) {
      const angle = (turn * k) / steps;
      const nx = ay * Math.cos(angle) + ax * Math.sin(angle);
      const ny = ay * Math.sin(angle) - ax * Math.cos(angle);
      points.push({ x: cx + side * nx * r, y: cy + side * ny * r, nx, ny });
    }
  });
  return points;
}

/** Revolves a closed counter-clockwise `[r, z]` profile around Z. Edges get a real bevel. */
export function turned(profile: readonly Corner[], bevel = 0.35, segments = 192): BufferGeometry {
  const mesh = new MeshBuilder();
  const outline = filletOutline(profile, bevel, 5);
  const columns = segments + 1;
  for (const p of outline) {
    for (let j = 0; j < columns; j++) {
      const angle = (j / segments) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      mesh.vertex([p.x * c, p.x * s, p.y], [p.nx * c, p.nx * s, p.ny], [angle * p.x, p.y], [-s, c, 0, 1]);
    }
  }
  outline.forEach((p, i) => {
    const next = (i + 1) % outline.length;
    const q = at(outline, next);
    if ((p.x < 1e-4 && q.x < 1e-4) || Math.hypot(p.x - q.x, p.y - q.y) < 1e-6) return;
    for (let j = 0; j < segments; j++) {
      const a = i * columns + j;
      const c = next * columns + j;
      mesh.triangle(a, a + 1, c + 1);
      mesh.triangle(a, c + 1, c);
    }
  });
  return mesh.build();
}

export interface PrismOptions {
  bevel?: number;
  /** Openings through the prism, counter-clockwise. */
  holes?: readonly (readonly Point[])[];
}

/** Extrudes a closed counter-clockwise outline along Z from 0 to `depth`. Corner radii must be >= bevel. */
export function prism(corners: readonly Corner[], depth: number, options: PrismOptions = {}): BufferGeometry {
  const { bevel = 0.4, holes = [] } = options;
  const mesh = new MeshBuilder();
  const outline = filletOutline(corners, bevel, 10);
  const layers: { inset: number; z: number; flat: number; up: number }[] = [];
  const steps = bevel > 0 ? 5 : 0;
  for (const end of [-1, 1]) {
    for (let k = 0; k <= steps; k++) {
      const angle = steps === 0 ? 0 : ((end < 0 ? k - steps : k) / steps) * (Math.PI / 2);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      layers.push({ inset: bevel * (1 - c), z: (end < 0 ? bevel : depth - bevel) + bevel * s, flat: c, up: s });
    }
  }
  const columns = outline.length + 1;
  for (const layer of layers) {
    let length = 0;
    for (let i = 0; i < columns; i++) {
      const p = at(outline, i);
      const before = at(outline, i - 1);
      if (i > 0) length += Math.hypot(p.x - before.x, p.y - before.y);
      mesh.vertex(
        [p.x - p.nx * layer.inset, p.y - p.ny * layer.inset, layer.z],
        [p.nx * layer.flat, p.ny * layer.flat, layer.up],
        [length, layer.z],
        [-p.ny, p.nx, 0, 1],
      );
    }
  }
  for (let k = 0; k + 1 < layers.length; k++) {
    for (let i = 0; i + 1 < columns; i++) {
      const a = k * columns + i;
      const c = a + columns;
      mesh.triangle(a, a + 1, c + 1);
      mesh.triangle(a, c + 1, c);
    }
  }

  const contour: Vector2[] = [];
  for (const p of outline) {
    const point = new Vector2(p.x - p.nx * bevel, p.y - p.ny * bevel);
    const last = contour.at(-1);
    if (!last || last.distanceTo(point) > 1e-4) contour.push(point);
  }
  const cutouts = holes.map((hole) => hole.map(([x, y]) => new Vector2(x, y)));
  const faces = ShapeUtils.triangulateShape(contour, cutouts);
  const flat = [contour, ...cutouts].flat();
  for (const [z, up] of [
    [0, -1],
    [depth, 1],
  ] as const) {
    const ids = flat.map((p) => mesh.vertex([p.x, p.y, z], [0, 0, up], [p.x, p.y], [1, 0, 0, up]));
    for (const [a = 0, b = 0, c = 0] of faces) {
      const [ia, ib, ic] = [at(ids, a), at(ids, b), at(ids, c)];
      if (up > 0) mesh.triangle(ia, ib, ic);
      else mesh.triangle(ia, ic, ib);
    }
  }
  for (const hole of holes) {
    hole.forEach(([x, y], i) => {
      const [qx, qy] = at(hole, i + 1);
      const length = Math.hypot(qx - x, qy - y);
      if (length < 1e-6) return;
      const [dx, dy] = [(qx - x) / length, (qy - y) / length];
      const corner = (cx: number, cy: number, z: number, u: number) =>
        mesh.vertex([cx, cy, z], [-dy, dx, 0], [u, z], [dx, dy, 0, 1]);
      const [a, b] = [corner(x, y, 0, 0), corner(qx, qy, 0, length)];
      const [c, d] = [corner(qx, qy, depth, length), corner(x, y, depth, 0)];
      mesh.triangle(a, c, b);
      mesh.triangle(a, d, c);
    });
  }
  return mesh.build();
}

/** A grid wrapped around Z whose radius depends on angle and height: knurls, flutes. */
function wrapped(
  radius: (angle: number, z: number) => number,
  [from, to]: Point,
  segments: number,
  rows: number,
): BufferGeometry {
  const mesh = new MeshBuilder();
  const e = 1e-3;
  for (let i = 0; i <= rows; i++) {
    const z = from + ((to - from) * i) / rows;
    for (let j = 0; j <= segments; j++) {
      const angle = (j / segments) * Math.PI * 2;
      const r = radius(angle, z);
      const byAngle = (radius(angle + e, z) - radius(angle - e, z)) / (2 * e) / r;
      const byZ = (radius(angle, z + e) - radius(angle, z - e)) / (2 * e);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const length = Math.hypot(1, byAngle, byZ);
      mesh.vertex(
        [r * c, r * s, z],
        [(c + s * byAngle) / length, (s - c * byAngle) / length, -byZ / length],
        [angle * r, z],
        [-s, c, 0, 1],
      );
    }
  }
  const columns = segments + 1;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * columns + j;
      const c = a + columns;
      mesh.triangle(a, a + 1, c + 1);
      mesh.triangle(a, c + 1, c);
    }
  }
  return mesh.build();
}

const ridge = (t: number) => 1 - Math.abs((((t % 1) + 1) % 1) * 2 - 1);

/** Diamond knurl: two crossed families of V-grooves. */
export function knurled(radius: number, range: Point, count: number, depth: number): BufferGeometry {
  const pitch = (2 * Math.PI * radius) / count;
  const height = (angle: number, z: number) => {
    const u = (angle / (2 * Math.PI)) * count;
    const v = z / pitch;
    return radius - depth + depth * Math.min(1, 1.35 * Math.min(ridge(u + v), ridge(u - v)));
  };
  return wrapped(height, range, count * 8, Math.max(8, Math.round(((range[1] - range[0]) / pitch) * 8)));
}

/** Straight finger flutes, faded out towards both ends. */
export function fluted(radius: number, range: Point, count: number, depth: number): BufferGeometry {
  const [from, to] = range;
  const height = (angle: number, z: number) => {
    const wave = (0.5 + 0.5 * Math.cos(angle * count)) ** 1.5;
    const edge = Math.min(1, Math.max(0, Math.min(z - from, to - z) / 1.2));
    return radius - depth * wave * Math.sin((edge * Math.PI) / 2);
  };
  return wrapped(height, range, count * 20, 36);
}

export function rect(width: number, height: number, radius: number, cx = 0, cy = 0): Corner[] {
  const [w, h] = [width / 2, height / 2];
  return [
    [cx - w, cy - h, radius],
    [cx + w, cy - h, radius],
    [cx + w, cy + h, radius],
    [cx - w, cy + h, radius],
  ];
}

export function rectHole(width: number, height: number, radius: number, cx = 0, cy = 0): Point[] {
  return filletOutline(rect(width, height, radius, cx, cy), radius, 6).map((p) => [p.x, p.y] as const);
}

export function circleHole(radius: number, cx = 0, cy = 0, segments = 128): Point[] {
  return Array.from({ length: segments }, (_, i) => {
    const angle = (i / segments) * Math.PI * 2;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)] as const;
  });
}

/** Annular sector, used for bayonet lugs. Angles in radians. */
export function sector(inner: number, outer: number, from: number, to: number): Corner[] {
  const steps = 16;
  const arc = (r: number, a: number, b: number) =>
    Array.from({ length: steps + 1 }, (_, i): Corner => {
      const angle = a + ((b - a) * i) / steps;
      return [r * Math.cos(angle), r * Math.sin(angle)];
    });
  return [...arc(outer, from, to), ...arc(inner, to, from)];
}
