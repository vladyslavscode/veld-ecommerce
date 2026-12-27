import { DataTexture, DoubleSide, MeshPhysicalMaterial, RepeatWrapping, RGBAFormat, Vector2 } from "three";

/** Deterministic noise, so every render of a product is identical. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Tileable pebbled leatherette as a normal map (Worley noise). */
function leatherNormalMap(size = 512, cells = 18, strength = 3.2): DataTexture {
  const next = random(7);
  const seeds = Array.from({ length: cells * cells }, () => [next(), next()] as const);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [u, v] = [(x / size) * cells, (y / size) * cells];
      const [cx, cy] = [Math.floor(u), Math.floor(v)];
      let first = 9;
      let second = 9;
      for (let j = cy - 1; j <= cy + 1; j++) {
        for (let i = cx - 1; i <= cx + 1; i++) {
          const seed = seeds[((j + cells) % cells) * cells + ((i + cells) % cells)] ?? [0.5, 0.5];
          const d = Math.hypot(i + seed[0] - u, j + seed[1] - v);
          if (d < first) [first, second] = [d, first];
          else if (d < second) second = d;
        }
      }
      const t = Math.min(1, (second - first) / 0.42);
      height[y * size + x] = t * t * (3 - 2 * t);
    }
  }
  const data = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)] ?? 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x - 1, y) - sample(x + 1, y)) * strength;
      const dy = (sample(x, y - 1) - sample(x, y + 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = Math.round((dx / length) * 127.5 + 127.5);
      data[i + 1] = Math.round((dy / length) * 127.5 + 127.5);
      data[i + 2] = Math.round((1 / length) * 127.5 + 127.5);
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  // UVs are millimetres: one tile covers 17 mm, so a pebble is just under 1 mm.
  texture.repeat.set(1 / 17, 1 / 17);
  texture.needsUpdate = true;
  return texture;
}

export type Materials = ReturnType<typeof createMaterials>;

export function createMaterials() {
  const physical = MeshPhysicalMaterial;
  const grain = leatherNormalMap();
  const grained = (color: number, roughness: number, depth: number) =>
    new physical({ color, roughness, normalMap: grain, normalScale: new Vector2(depth, depth) });
  return {
    /** Bead-blasted, clear-anodised aluminium. */
    silver: new physical({ color: 0xb6b9b8, metalness: 1, roughness: 0.36 }),
    /** Turned and polished steel: mounts, screws, bezels. */
    steel: new physical({ color: 0xd2d2ce, metalness: 1, roughness: 0.17 }),
    /** Black anodised aluminium. */
    black: new physical({ color: 0x1e2122, metalness: 0.35, roughness: 0.4 }),
    /** Smooth black enamel. */
    enamel: new physical({ color: 0x0d0e0f, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.12 }),
    /** Light-absorbing interior. */
    flock: new physical({ color: 0x070808, roughness: 0.92, specularIntensity: 0.3 }),
    leather: new physical({
      color: 0x1f2122,
      roughness: 0.44,
      normalMap: grain,
      normalScale: new Vector2(1.3, 1.3),
    }),
    glass: new physical({ color: 0xffffff, roughness: 0, transmission: 1, ior: 1.62, specularColor: 0xbba6ff }),
    innerGlass: new physical({ color: 0xffffff, roughness: 0, transmission: 1, ior: 1.7, specularColor: 0xa6e0b4 }),
    groundGlass: new physical({ color: 0xaeb8b4, roughness: 0.55, clearcoat: 0.8, clearcoatRoughness: 0.08 }),
    white: new physical({ color: 0xe9ebe6, roughness: 0.6, side: DoubleSide }),
    ink: new physical({ color: 0x14191a, roughness: 0.6, side: DoubleSide }),
    /** The one signal colour of the brand, `filter` in the design tokens. */
    yellow: new physical({ color: 0xf2c230, roughness: 0.5, side: DoubleSide }),
    brass: new physical({ color: 0xc9a25a, metalness: 1, roughness: 0.3 }),
    /** Signal yellow anodising of the drop finish. */
    yellowAnodised: new physical({ color: 0xf2c230, metalness: 0.35, roughness: 0.38 }),
    walnut: new physical({ color: 0x5a3219, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.2 }),
    tanLeather: grained(0xa8692f, 0.5, 0.7),
    brownLeather: grained(0x4e2c17, 0.48, 0.7),
    blackLeather: grained(0x1b1c1d, 0.46, 0.7),
    oliveLeather: grained(0x4a4f2c, 0.5, 0.7),
    oliveCanvas: grained(0x585c3a, 0.92, 0.9),
    blackCanvas: grained(0x222425, 0.92, 0.9),
    filterGlass: new physical({ color: 0xffd23f, roughness: 0, transmission: 1, ior: 1.52 }),
  };
}
