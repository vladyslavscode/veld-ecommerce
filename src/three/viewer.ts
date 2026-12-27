// The interactive view of a build. Loaded only when the customer asks for it, so
// nothing may import this file statically. Plain three: a React renderer would
// not fit the chunk budget.
import {
  Box3,
  DirectionalLight,
  Group,
  Mesh,
  NeutralToneMapping,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Sphere,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import type { BuildRenders } from "@/domain/build";

import { SHOTS } from "./catalog";
import { createMaterials } from "./materials";

export interface Viewer {
  show(parts: BuildRenders): void;
  turn(degrees: number): void;
  dispose(): void;
}

type Slot = "body" | "lens" | "back" | "finder";
type Triple = readonly [number, number, number];

/** `--color-sunken`, the backdrop of the product renders. */
const BACKDROP = 0xe4e8e6;
const DURATION = 360;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Where each part sits, mm, and the way it travels onto the camera. */
const MOUNTS: Record<"box" | "field", Record<Slot, { at: Triple; from: Triple }>> = {
  box: {
    body: { at: [0, 0, 0], from: [0, 0, 0] },
    lens: { at: [0, -5, 36.6], from: [0, 0, 45] },
    back: { at: [0, 0, -31], from: [0, 0, -45] },
    finder: { at: [0, 57, 0], from: [0, 35, 0] },
  },
  field: {
    body: { at: [0, 0, 0], from: [0, 0, 0] },
    lens: { at: [0, -2, 42], from: [0, 0, 55] },
    back: { at: [0, -6, -88], from: [0, 0, -55] },
    finder: { at: [0, 80, -75], from: [0, 40, 0] },
  },
};

/** These are modelled with the side that faces away from the camera towards +Z. */
const REARWARD = /^(sheet-holder|instant-back)/;

export function createViewer(
  container: HTMLElement,
  { reducedMotion, onLost }: { reducedMotion: boolean; onLost: () => void },
): Viewer {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(BACKDROP);
  renderer.toneMapping = NeutralToneMapping;
  const canvas = renderer.domElement;
  // Decoration: every choice is made with the radio groups beside it.
  canvas.setAttribute("aria-hidden", "true");
  // Vertical swipes still scroll the page.
  canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab";
  canvas.addEventListener("webglcontextlost", onLost);
  container.append(canvas);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.7;
  room.dispose();
  pmrem.dispose();
  const key = new DirectionalLight(0xffffff, 1.2);
  key.position.set(-3, 5, 4);
  scene.add(key);

  const camera = new PerspectiveCamera(20, 4 / 3, 1, 5000);
  const materials = createMaterials();
  const built = new Map<string, Group>();
  const turntable = new Group();
  const assembly = new Group();
  turntable.add(assembly);
  scene.add(turntable);

  const shown = new Map<Slot, { name: string; model: Group }>();
  let moving: { slot: Slot; at: Triple; from: Triple; started: number }[] = [];
  let yaw = -30;
  let pitch = 0;
  let elevation = 24;
  let radius = 100;
  let field = false;
  let visible = true;
  let frame = 0;

  /** Draws once; keeps going only while a part is still travelling. */
  const draw = () => {
    if (frame === 0 && visible) frame = requestAnimationFrame(render);
  };

  function render(time: number) {
    frame = 0;
    moving = moving.filter(({ slot, at, from, started }) => {
      const t = Math.min(1, Math.max(0, (time - started) / DURATION));
      const rest = (1 - t) ** 3;
      shown.get(slot)?.model.position.set(at[0] + from[0] * rest, at[1] + from[1] * rest, at[2] + from[2] * rest);
      return t < 1;
    });
    turntable.rotation.set(rad(pitch), rad(yaw), 0);
    const distance = (radius / Math.sin(rad(camera.fov) / 2)) * 0.92;
    camera.position.set(0, Math.sin(rad(elevation)) * distance, Math.cos(rad(elevation)) * distance);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    if (moving.length > 0) draw();
  }

  function model(name: string): Group {
    let found = built.get(name);
    if (!found) {
      const shot = SHOTS[name];
      if (!shot) throw new Error(`No model for "${name}".`);
      found = shot.build(materials);
      built.set(name, found);
    }
    return found;
  }

  function show(parts: BuildRenders) {
    const first = shown.size === 0;
    const mounts = MOUNTS[parts.field ? "field" : "box"];
    if (first || parts.field !== field) {
      field = parts.field;
      // The same angle as the body's product render.
      yaw = field ? -48 : -30;
      elevation = field ? 22 : 24;
      pitch = 0;
    }
    for (const slot of ["body", "lens", "back", "finder"] as const) {
      const name = parts[slot];
      const previous = shown.get(slot);
      const { at, from } = mounts[slot];
      if (previous && previous.name !== name) assembly.remove(previous.model);
      if (name === undefined) {
        shown.delete(slot);
        continue;
      }
      const next = model(name);
      next.position.set(...at);
      if (slot === "back") next.rotation.set(0, REARWARD.test(name) ? Math.PI : 0, 0);
      if (previous?.name === name) continue;
      assembly.add(next);
      shown.set(slot, { name, model: next });
      moving = moving.filter((item) => item.slot !== slot);
      if (!first && !reducedMotion) moving.push({ slot, at, from, started: performance.now() });
    }
    // Frame what will be there once everything has arrived.
    assembly.position.set(0, 0, 0);
    turntable.rotation.set(0, 0, 0);
    turntable.updateMatrixWorld(true);
    const sphere = new Box3().setFromObject(assembly).getBoundingSphere(new Sphere(new Vector3()));
    assembly.position.copy(sphere.center).negate();
    radius = sphere.radius;
    draw();
  }

  const turn = (degrees: number) => {
    yaw += degrees;
    draw();
  };

  let drag: { x: number; y: number } | null = null;
  canvas.addEventListener("pointerdown", (event) => {
    drag = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag) return;
    yaw += (event.clientX - drag.x) * 0.5;
    pitch = Math.min(35, Math.max(-25, pitch + (event.clientY - drag.y) * 0.3));
    drag = { x: event.clientX, y: event.clientY };
    draw();
  });
  const release = () => void (drag = null);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  });
  resize.observe(container);
  const watch = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    draw();
  });
  watch.observe(container);

  return {
    show,
    turn,
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      watch.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      for (const group of built.values()) {
        group.traverse((object) => {
          if (object instanceof Mesh) object.geometry.dispose();
        });
      }
      for (const material of Object.values(materials)) material.dispose();
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
