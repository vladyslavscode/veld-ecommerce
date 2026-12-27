// Renders product images from src/three into public/products.
//   node scripts/render-products.ts [name ...] [--seconds=60] [--size=1600x1200] [--out=public/products]
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { chromium } from "@playwright/test";
import { createServer } from "vite";

const root = resolve(import.meta.dirname, "..");
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seconds: { type: "string", default: "60" },
    size: { type: "string", default: "1600x1200" },
    out: { type: "string", default: "public/products" },
  },
});
const [width = 0, height = 0] = values.size.split("x").map(Number);
const seconds = Number(values.seconds);
if (!(width > 0 && height > 0 && seconds > 0)) throw new Error("Expected --size=WIDTHxHEIGHT and --seconds=NUMBER.");

const server = await createServer({
  configFile: false,
  root,
  appType: "mpa",
  logLevel: "error",
  cacheDir: join(root, "node_modules/.vite-render"),
  resolve: { alias: { "@": join(root, "src") } },
  // three loads once: the path tracer must share the instance used by the models.
  optimizeDeps: { entries: ["scripts/render/studio.ts"] },
  server: { host: "127.0.0.1", port: 5190 },
});

// Edge is already on Windows; elsewhere run `npx playwright install chromium` first.
// The profile keeps compiled shaders: the path tracer takes most of a minute to compile cold.
const browser = await chromium.launchPersistentContext(join(root, "node_modules/.cache/veld-render"), {
  ...(process.platform === "win32" ? { channel: "msedge" } : {}),
  args: ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])],
});
try {
  await server.listen();
  const page = await browser.newPage();
  const crashed = new Promise<never>((_, reject) => {
    page.on("pageerror", reject);
    page.on("crash", () => reject(new Error("The render page crashed.")));
  });
  crashed.catch(() => undefined);
  page.on("console", (message) => {
    if (message.type() === "error") console.error(message.text());
  });
  const address = server.resolvedUrls?.local[0];
  if (!address) throw new Error("The render server has no address.");
  await page.goto(new URL("scripts/render/index.html", address).href);
  await Promise.race([crashed, page.waitForFunction(() => window.studio !== undefined, null, { timeout: 30_000 })]);

  const shots = positionals.length > 0 ? positionals : await page.evaluate(() => window.studio?.shots ?? []);
  await mkdir(resolve(root, values.out), { recursive: true });
  for (const name of shots) {
    const started = performance.now();
    const result = await Promise.race([
      crashed,
      page.evaluate(([shot, options]) => window.studio?.renderProduct(shot, options), [name, { width, height, seconds }] as const),
    ]);
    if (!result) throw new Error("The studio did not load.");
    const file = join(resolve(root, values.out), `${name}.jpg`);
    await writeFile(file, Buffer.from(result.jpeg.slice(result.jpeg.indexOf(",") + 1), "base64"));
    console.log(`${file}: ${result.samples} samples, ${((performance.now() - started) / 1000).toFixed(0)}s`);
  }
} finally {
  await browser.close();
  await server.close();
}
