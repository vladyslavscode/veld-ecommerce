// Budgets from CLAUDE.md section 9. Run `npm run build` first.
// First-load files are read from the prerendered HTML of each route.
import { existsSync, globSync, readFileSync } from "node:fs";

function assets(page, pattern) {
  const file = `.next/server/app/${page}.html`;
  if (!existsSync(file)) throw new Error(`${file} is missing: run "npm run build" first.`);

  const html = readFileSync(file, "utf8");
  const found = [...html.matchAll(pattern)].map((match) => `.next/${decodeURIComponent(match[1])}`);
  if (found.length === 0) throw new Error(`${file}: nothing matched ${pattern}.`);
  return [...new Set(found)];
}

// The 3D view is fetched on demand, so no HTML names it: find it by the renderer
// it carries, and make sure no page loads it up front.
function lazy3d(firstLoad) {
  const found = globSync(".next/static/chunks/**/*.js")
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => readFileSync(file, "utf8").includes("WebGLRenderer"));
  if (found.length === 0) throw new Error("No chunk holds the 3D renderer.");
  const early = found.filter((file) => firstLoad.includes(file));
  if (early.length > 0) throw new Error(`The 3D renderer is in a first load: ${early.join(", ")}`);
  return found;
}

// `nomodule` polyfills never load in supported browsers.
const scripts = /<script\b(?![^>]*\bnoModule\b)[^>]*?\bsrc="\/_next\/(static\/[^"?]+\.js)/gi;
const styles = /<link\b(?=[^>]*\brel="stylesheet")[^>]*?\bhref="\/_next\/(static\/[^"?]+\.css)/gi;

const configure = assets("configure", scripts);

const budgets = [
  { name: "home: first-load JS", path: assets("index", scripts), limit: "185 kB", gzip: true },
  { name: "PLP: first-load JS", path: assets("shop", scripts), limit: "185 kB", gzip: true },
  { name: "PLP: CSS", path: assets("shop", styles), limit: "20 kB", gzip: true },
  { name: "PDP: first-load JS", path: assets("product/[slug]", scripts), limit: "195 kB", gzip: true },
  { name: "PDP: CSS", path: assets("product/[slug]", styles), limit: "20 kB", gzip: true },
  { name: "cart: first-load JS", path: assets("cart", scripts), limit: "195 kB", gzip: true },
  { name: "cart: CSS", path: assets("cart", styles), limit: "20 kB", gzip: true },
  { name: "compare: first-load JS", path: assets("compare", scripts), limit: "195 kB", gzip: true },
  { name: "compare: CSS", path: assets("compare", styles), limit: "20 kB", gzip: true },
  { name: "drop: first-load JS", path: assets("drops/[slug]", scripts), limit: "195 kB", gzip: true },
  { name: "drop: CSS", path: assets("drops/[slug]", styles), limit: "20 kB", gzip: true },
  // Stripe.js comes from Stripe and only at the payment step, so it is not counted.
  { name: "checkout: first-load JS", path: assets("checkout", scripts), limit: "205 kB", gzip: true },
  { name: "checkout: CSS", path: assets("checkout", styles), limit: "20 kB", gzip: true },
  { name: "configure: first-load JS", path: configure, limit: "200 kB", gzip: true },
  { name: "configure: CSS", path: assets("configure", styles), limit: "20 kB", gzip: true },
  { name: "configure: lazy 3D chunk", path: lazy3d(configure), limit: "250 kB", gzip: true },
  { name: "home: CSS", path: assets("index", styles), limit: "20 kB", gzip: true },
  // next/font marks preloaded subsets with ".p."; the others load only when their
  // glyphs appear. woff2 is already compressed, so it is measured as is.
  { name: "preloaded fonts", path: ".next/static/media/*.p.*.woff2", limit: "100 kB", gzip: false, brotli: false },
];

export default budgets;
