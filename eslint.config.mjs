import { fileURLToPath } from "node:url";

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";

const element = (type) => ({ element: { type } });

/** `from` may import any of the listed layers. */
const layer = (from, allowed) => ({
  from: element(from),
  allow: { to: { element: { types: allowed } } },
});

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([".next/**", "out/**", "coverage/**", "playwright-report/**", "test-results/**", ".lighthouseci/**", "next-env.d.ts"]),
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { boundaries },
    settings: {
      "import/resolver": {
        typescript: { project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)) },
      },
      // Next looks for this file at the root of src; it is composition, like a route.
      "boundaries/files": [{ pattern: "src/instrumentation.ts", category: "instrumentation" }],
      "boundaries/elements": [
        { type: "app", pattern: "src/app" },
        { type: "config", pattern: "src/config" },
        { type: "domain", pattern: "src/domain" },
        { type: "contracts", pattern: "src/contracts" },
        { type: "server", pattern: "src/server" },
        { type: "feature", pattern: "src/features/*", capture: ["feature"] },
        { type: "ui", pattern: "src/ui" },
        { type: "lib", pattern: "src/lib" },
        { type: "three", pattern: "src/three" },
        { type: "scripts", pattern: "scripts" },
        { type: "tests", pattern: "tests" },
      ],
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            layer("app", ["app", "config", "domain", "contracts", "server", "feature", "ui", "lib", "three"]),
            layer("config", ["config"]),
            layer("domain", ["domain"]),
            layer("contracts", ["contracts", "domain"]),
            layer("server", ["server", "domain", "contracts", "config", "lib"]),
            layer("ui", ["ui", "lib"]),
            layer("lib", ["lib"]),
            layer("three", ["three", "domain", "lib"]),
            layer("feature", ["domain", "contracts", "ui", "lib", "config"]),
            // A feature sees its own files, never another feature.
            {
              from: element("feature"),
              allow: { to: { element: { type: "feature", captured: { feature: "{{ from.element.captured.feature }}" } } } },
            },
            // `three` only through import(), which is what next/dynamic needs.
            {
              from: element("feature"),
              allow: { to: element("three"), dependency: { nodeKind: "dynamic-import" } },
            },
            layer("scripts", ["scripts", "config", "domain", "contracts", "server", "lib", "three"]),
            {
              from: { file: { categories: "instrumentation" } },
              allow: { to: element(["config", "server"]) },
            },
            layer("tests", ["tests", "app", "config", "domain", "contracts", "server", "feature", "ui", "lib", "three"]),
          ],
        },
      ],
    },
  },
  {
    // A file in a folder that is not a known layer escapes the rules above.
    files: ["src/**/*.{ts,tsx}"],
    rules: { "boundaries/no-unknown-files": "error" },
  },
  {
    // The domain is plain TypeScript: no packages, no clock.
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { regex: "^(?!\\.{1,2}/|@/domain/)", message: "src/domain may import only from src/domain." },
          ],
        },
      ],
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now", message: "Pass `now` as an argument." },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "Pass `now` as an argument." },
      ],
    },
  },
]);
