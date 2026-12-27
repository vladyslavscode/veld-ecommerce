import { Group, Mesh, type BufferGeometry, type Material } from "three";

import { knurled, prism, rect, turned, type Point } from "./geometry";
import type { Materials } from "./materials";

export type Triple = readonly [number, number, number];

export interface Placement {
  at?: Triple;
  turn?: Triple;
}

export function place<T extends Group | Mesh>(object: T, { at = [0, 0, 0], turn = [0, 0, 0] }: Placement): T {
  object.position.set(...at);
  object.rotation.set(...turn);
  return object;
}

export function part(geometry: BufferGeometry, material: Material, placement: Placement = {}): Mesh {
  return place(new Mesh(geometry, material), placement);
}

/** Physical interface shared by every V1 body and lens, mm. */
export const V1_MOUNT = { throat: 31, flange: 41, lugs: 3 } as const;

/** Slotted countersunk screw facing +Z. */
export function screw(m: Materials, radius: number, placement: Placement, slot = 0.6): Group {
  const group = new Group();
  group.add(
    part(turned([[0, -0.5], [radius, -0.5], [radius, 0.22], [0, 0.35]], 0.12, 40), m.steel),
    part(prism(rect(radius * 1.7, radius * 0.26, 0.05), 0.06, { bevel: 0.02 }), m.flock, {
      at: [0, 0, 0.29],
      turn: [0, 0, slot],
    }),
  );
  return place(group, placement);
}

/** Cylinder with a diamond-knurled grip and plain chamfered ends, facing +Z. */
export function knob(material: Material, radius: number, height: number, count: number, placement: Placement = {}): Group {
  const group = new Group();
  const lip = Math.min(1.1, height * 0.16);
  const grip: Point = [lip, height - lip];
  group.add(
    part(turned([[0, 0], [radius, 0], [radius, lip], [radius - 0.6, lip], [radius - 0.6, height - lip], [radius, height - lip], [radius, height], [0, height]], 0.25), material),
    part(knurled(radius, grip, count, 0.55), material),
  );
  return place(group, placement);
}
