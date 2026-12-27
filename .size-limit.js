// Budgets from CLAUDE.md section 9. Run `npm run build` first.
// First-load files are read from the prerendered HTML of each route.
import { existsSync, readFileSync } from "node:fs";

function assets(page, pattern) {
  const file = `.next/server/app/${page}.html`;
  if (!existsSync(file)) throw new Error(`${file} is missing: run "npm run build" first.`);

  const html = readFileSync(file, "utf8");
  const found = [...html.matchAll(pattern)].map((match) => `.next/${decodeURIComponent(match[1])}`);
  if (found.length === 0) throw new Error(`${file}: nothing matched ${pattern}.`);
  return [...new Set(found)];
}

// `nomodule` polyfills never load in supported browsers.
const scripts = /<script\b(?![^>]*\bnoModule\b)[^>]*?\bsrc="\/_next\/(static\/[^"?]+\.js)/gi;
const styles = /<link\b(?=[^>]*\brel="stylesheet")[^>]*?\bhref="\/_next\/(static\/[^"?]+\.css)/gi;

const budgets = [
  { name: "home: first-load JS", path: assets("index", scripts), limit: "185 kB", gzip: true },
  { name: "PLP: first-load JS", path: assets("shop", scripts), limit: "185 kB", gzip: true },
  { name: "PLP: CSS", path: assets("shop", styles), limit: "20 kB", gzip: true },
  { name: "PDP: first-load JS", path: assets("product/[slug]", scripts), limit: "195 kB", gzip: true },
  { name: "PDP: CSS", path: assets("product/[slug]", styles), limit: "20 kB", gzip: true },
  { name: "cart: first-load JS", path: assets("cart", scripts), limit: "195 kB", gzip: true },
  { name: "cart: CSS", path: assets("cart", styles), limit: "20 kB", gzip: true },
  { name: "home: CSS", path: assets("index", styles), limit: "20 kB", gzip: true },
  // next/font marks preloaded subsets with ".p."; the others load only when their
  // glyphs appear. woff2 is already compressed, so it is measured as is.
  { name: "preloaded fonts", path: ".next/static/media/*.p.*.woff2", limit: "100 kB", gzip: false, brotli: false },
];

export default budgets;
