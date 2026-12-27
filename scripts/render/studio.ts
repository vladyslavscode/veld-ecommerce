// Runs in the browser started by scripts/render-products.ts.
import {
  Box3, Color, DataTexture, EquirectangularReflectionMapping, FloatType, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NeutralToneMapping, NoToneMapping, PerspectiveCamera, PlaneGeometry, RectAreaLight, RGBAFormat, Scene, Vector3, WebGLRenderer,
} from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { DenoiseMaterial, WebGLPathTracer } from "three-gpu-pathtracer";

import { createBody } from "@/three/body";
import { createFilmBack } from "@/three/film-back";
import { createLens } from "@/three/lens";
import { createMaterials } from "@/three/materials";

interface Shot {
  build: () => Group;
  /** Object rotation around X then Y, degrees. */
  pose: readonly [number, number, number];
  /** Camera elevation, degrees. */
  elevation: number;
  /** Part of the frame the object may fill. */
  fill: number;
}

const materials = createMaterials();
const SHOTS: Record<string, Shot> = {
  "body-69": { build: () => createBody(materials), pose: [0, -30, 0], elevation: 24, fill: 0.74 },
  "lens-80": { build: () => createLens(materials), pose: [0, -38, -24], elevation: 24, fill: 0.68 },
  "back-69": { build: () => createFilmBack(materials), pose: [0, 147, 0], elevation: 24, fill: 0.74 },
};

/** `sunken` from the design tokens: the page colour behind every render. */
const BACKDROP = 0xe4e8e6;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Studio surroundings: soft white above, darker flags at the sides so metal gets contrast. */
function surroundings(): DataTexture {
  const [w, h] = [256, 128];
  const data = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const up = Math.sin((y / (h - 1) - 0.5) * Math.PI);
      const around = Math.cos((x / w) * Math.PI * 4);
      const value = 0.42 + 0.38 * Math.max(0, up) + 0.2 * around * (1 - Math.abs(up));
      data.set([value, value * 1.005, value * 1.01, 1], (y * w + x) * 4);
    }
  }
  const texture = new DataTexture(data, w, h, RGBAFormat, FloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function softbox(at: readonly [number, number, number], size: readonly [number, number], intensity: number, target: Vector3) {
  const light = new RectAreaLight(0xffffff, intensity, ...size);
  light.position.set(...at);
  light.lookAt(target);
  return light;
}

export interface RenderOptions {
  width: number;
  height: number;
  seconds: number;
}

async function trace(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, seconds: number) {
  const tracer = new WebGLPathTracer(renderer);
  tracer.tiles.set(2, 2);
  tracer.bounces = 7;
  tracer.transmissiveBounces = 8;
  tracer.filterGlossyFactor = 0.4;
  tracer.renderDelay = 0;
  tracer.fadeDuration = 0;
  tracer.minSamples = 1;
  tracer.dynamicLowRes = false;
  tracer.rasterizeScene = false;
  tracer.textureSize.set(1024, 1024);
  tracer.setScene(scene, camera);
  let started = 0;
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  while (started === 0 || performance.now() - started < seconds * 1000 || tracer.samples % 1 !== 0) {
    tracer.renderSample();
    // Reading a pixel waits for the GPU, so the queue never grows and the time limit is honest.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (started === 0 && tracer.samples >= 1) started = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  // Edge-preserving filter for the residual grain; engraving and knurls stay sharp.
  const denoise = new FullScreenQuad(new DenoiseMaterial({ map: tracer.target.texture, sigma: 2, kSigma: 1, threshold: 0.045 }));
  denoise.render(renderer);
  denoise.dispose();
  const samples = Math.round(tracer.samples);
  const image = await createImageBitmap(renderer.domElement);
  tracer.dispose();
  return { image, samples };
}

function pixels(source: CanvasImageSource, width: number, height: number, blur = 0): Uint8ClampedArray {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas is unavailable.");
  if (blur > 0) context.filter = `blur(${blur}px)`;
  context.drawImage(source, 0, 0);
  return context.getImageData(0, 0, width, height).data;
}

const toLinear = (v: number) => (v <= 10.31 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

async function renderProduct(name: string, { width, height, seconds }: RenderOptions) {
  const shot = SHOTS[name];
  if (!shot) throw new Error(`Unknown shot "${name}".`);

  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;

  // The model is in mm; decimetres keep ray offsets in a comfortable range.
  const product = new Group();
  const model = shot.build();
  model.rotation.set(rad(shot.pose[0]), rad(shot.pose[1]), rad(shot.pose[2]), "YXZ");
  product.add(model);
  product.scale.setScalar(0.01);
  product.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(product, true);
  product.position.y = -bounds.min.y;
  product.updateMatrixWorld(true);
  bounds.setFromObject(product, true);
  const center = bounds.getCenter(new Vector3());

  const camera = new PerspectiveCamera(20, width / height, 0.1, 200);
  const e = rad(shot.elevation);
  const direction = new Vector3(0, Math.sin(e), Math.cos(e));
  const fit = (distance: number) => {
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
  };
  // Fit the actual vertices, not the bounding box, and centre them in the frame.
  const vertices: Vector3[] = [];
  product.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const position = object.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i += 7) vertices.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld));
  });
  let distance = 8;
  for (let round = 0; round < 6; round++) {
    fit(distance);
    const box = new Box3().setFromPoints(vertices.map((v) => v.clone().project(camera)));
    const extent = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2;
    const [ox, oy] = [(box.max.x + box.min.x) / 2, (box.max.y + box.min.y) / 2];
    const half = distance * Math.tan(rad(10));
    center.add(new Vector3(ox * half * camera.aspect, oy * half, 0).applyQuaternion(camera.quaternion));
    distance *= extent / shot.fill;
  }
  fit(distance);

  const scene = new Scene();
  scene.environment = surroundings();
  scene.environmentIntensity = 0.55;
  scene.background = new Color(BACKDROP);
  const floor = new Mesh(new PlaneGeometry(80, 80), new MeshStandardMaterial({ color: 0xc8c8c8, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(
    floor,
    softbox([-3.2, 4.6, 2.2], [3.2, 3.2], 6.5, center),
    softbox([4.2, 2.6, 0.4], [1, 3.6], 7, center),
    softbox([0.8, 3.2, -4], [4, 1.6], 3, center),
    // Low strip that draws the highlight on the front element.
    softbox([-4.6, 1.5, 1.3], [1.1, 2.4], 6, center),
  );
  scene.updateMatrixWorld(true);

  // The empty set first: dividing by it leaves only the shadow, on an exact page colour.
  const empty = await trace(renderer, scene, camera, Math.max(3, seconds * 0.15));
  scene.add(product);
  scene.updateMatrixWorld(true);
  const full = await trace(renderer, scene, camera, seconds);

  // Antialiased silhouette.
  renderer.toneMapping = NoToneMapping;
  const silhouette = new Scene();
  silhouette.background = new Color(0x000000);
  silhouette.overrideMaterial = new MeshBasicMaterial({ color: 0xffffff });
  silhouette.add(product);
  renderer.render(silhouette, camera);
  const mask = pixels(renderer.domElement, width, height);

  const plate = pixels(empty.image, width, height, 14);
  const beauty = pixels(full.image, width, height);
  const soft = pixels(full.image, width, height, 1.2);
  const output = new ImageData(width, height);
  const backdrop = [(BACKDROP >> 16) & 255, (BACKDROP >> 8) & 255, BACKDROP & 255].map(toLinear);
  for (let i = 0; i < output.data.length; i += 4) {
    const cover = (mask[i] ?? 0) / 255;
    for (let c = 0; c < 3; c++) {
      const shade = Math.min(1, toLinear(soft[i + c] ?? 0) / Math.max(1e-4, toLinear(plate[i + c] ?? 0)));
      const ground = (backdrop[c] ?? 0) * shade;
      output.data[i + c] = Math.round(toSrgb(cover * toLinear(beauty[i + c] ?? 0) + (1 - cover) * ground));
    }
    output.data[i + 3] = 255;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.putImageData(output, 0, 0);
  renderer.dispose();
  renderer.forceContextLoss();
  return { png: canvas.toDataURL("image/png"), samples: full.samples };
}

declare global {
  interface Window {
    studio?: { shots: string[]; renderProduct: typeof renderProduct };
  }
}

window.studio = { shots: Object.keys(SHOTS), renderProduct };
