// Lab measurements Lighthouse does not make: interaction latency (INP) under a
// 4x CPU throttle and the frame rate of the 3D view. Needs a running server:
//   npm run build && npm run start -- --port 3300
//   node scripts/measure.ts http://localhost:3300
// Uses the installed Chrome in a window, so the frames are drawn by the GPU.
import { chromium, devices, type Page } from "@playwright/test";

const origin = process.argv[2] ?? "http://localhost:3300";
const THROTTLE = 4;
const RUNS = 5;

/** Longest event of each interaction, which is what INP reports. */
const OBSERVE = `
  window.__interactions = new Map();
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!entry.interactionId) continue;
      const before = window.__interactions.get(entry.interactionId) ?? 0;
      window.__interactions.set(entry.interactionId, Math.max(before, entry.duration));
    }
  }).observe({ type: "event", durationThreshold: 16, buffered: true });
`;

const browser = await chromium.launch({ channel: "chrome", headless: false });

async function open(path: string, throttle: number): Promise<Page> {
  const context = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await context.newPage();
  await page.addInitScript(OBSERVE);
  const session = await context.newCDPSession(page);
  await page.goto(`${origin}${path}`, { waitUntil: "networkidle" });
  await session.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  return page;
}

const settle = (page: Page) => page.waitForTimeout(700);

async function durations(page: Page): Promise<number[]> {
  return page.evaluate(() => [...(window as unknown as { __interactions: Map<number, number> }).__interactions.values()]);
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

interface Scenario {
  name: string;
  path: string;
  act(page: Page): Promise<void>;
}

const scenarios: Scenario[] = [
  {
    name: "filter the catalog",
    path: "/shop",
    async act(page) {
      // A phone keeps the filters behind this button.
      await page.getByRole("button", { name: /^Filters/ }).click();
      await settle(page);
      for (const name of ["6x9", "V2", "In stock"]) {
        await page.getByRole("checkbox", { name }).click();
        await settle(page);
      }
    },
  },
  {
    name: "add to cart and change quantity",
    path: "/product/cable-release",
    async act(page) {
      await page.getByRole("button", { name: "Add to cart" }).click();
      const drawer = page.getByRole("dialog", { name: "Cart" });
      await drawer.getByRole("button", { name: /^Increase quantity/ }).click();
      await settle(page);
      await drawer.getByRole("button", { name: /^Decrease quantity/ }).click();
      await settle(page);
    },
  },
  {
    name: "change a part in the configurator",
    path: "/configure",
    async act(page) {
      const body = page.getByRole("group", { name: "Body", exact: true });
      for (const name of ["F45 Field Body", "M9 Body"]) {
        await body.getByRole("radio", { name }).click();
        await settle(page);
      }
    },
  },
];

console.log(`INP, ${THROTTLE}x CPU throttle, Pixel 7 viewport, worst interaction per run, ${RUNS} runs`);
for (const { name, path, act } of scenarios) {
  const worst: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    const page = await open(path, THROTTLE);
    await act(page);
    await settle(page);
    const seen = await durations(page);
    // Interactions under the 16 ms reporting threshold leave no entry.
    worst.push(seen.length > 0 ? Math.max(...seen) : 16);
    await page.context().close();
  }
  console.log(`  ${name}: median ${median(worst)} ms, max ${Math.max(...worst)} ms`);
}

/** Drags the view for a few seconds and counts the frames that drew something. */
async function frames(throttle: number) {
  const page = await open("/configure", 1);
  await page.getByRole("button", { name: "View in 3D" }).click();
  await page.getByRole("button", { name: "Turn left" }).waitFor();
  const canvas = page.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", { rate: throttle });

  await page.evaluate(() => {
    const counter = { frames: 0, drawn: false, from: performance.now() };
    (window as unknown as { __fps: typeof counter }).__fps = counter;
    const proto = WebGL2RenderingContext.prototype;
    for (const name of ["drawElements", "drawArrays"] as const) {
      const real = proto[name] as (...args: number[]) => void;
      proto[name] = function (this: WebGL2RenderingContext, ...args: number[]) {
        counter.drawn = true;
        real.apply(this, args);
      };
    }
    const tick = () => {
      if (counter.drawn) counter.frames += 1;
      counter.drawn = false;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const box = (await canvas.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  const until = Date.now() + 5000;
  for (let step = 0; Date.now() < until; step += 1) {
    await page.mouse.move(box.x + box.width / 2 + Math.sin(step / 20) * box.width * 0.4, y);
  }
  await page.mouse.up();

  const result = await page.evaluate(() => {
    const counter = (window as unknown as { __fps: { frames: number; from: number } }).__fps;
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return {
      fps: counter.frames / ((performance.now() - counter.from) / 1000),
      gpu: String(info && gl ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown"),
    };
  });
  await page.context().close();
  return result;
}

console.log("3D view, dragging for 5 s");
for (const throttle of [1, THROTTLE]) {
  const { fps, gpu } = await frames(throttle);
  console.log(`  ${throttle}x CPU: ${fps.toFixed(1)} frames per second (${gpu})`);
}
await browser.close();
