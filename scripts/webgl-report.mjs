// Prints what WebGL the test browser has, with and without software rendering.
// Run in CI before the end-to-end tests, so a failing 3D test can be explained.
import { chromium } from "@playwright/test";

import { SOFTWARE_WEBGL_ARGS } from "./software-webgl.mjs";

const channel = process.env.BROWSER_CHANNEL;

for (const [label, args] of [
  ["default", []],
  ["software rendering", SOFTWARE_WEBGL_ARGS],
  ...(process.argv.includes("--without-gpu") ? [["no GPU, no software fallback", ["--disable-gpu", "--disable-software-rasterizer"]]] : []),
]) {
  const browser = await chromium.launch({ args, ...(channel && { channel }) });
  const page = await browser.newPage();
  const found = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return "no WebGL2 context";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  });
  console.log(`WebGL (${label}): ${found}  [Chromium ${browser.version()}]`);
  await browser.close();
}
