import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ESLint } from "eslint";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Lints a throwaway project with the real eslint.config.mjs, so a config change
// that silently stops enforcing a layer boundary fails here.

const configFile = fileURLToPath(new URL("../../eslint.config.mjs", import.meta.url));

const targets = {
  "src/domain/money.ts": "export const value = 1;\n",
  "src/ui/button.ts": "export const value = 1;\n",
  "src/server/db.ts": "export const value = 1;\n",
  "src/three/viewer.ts": "export const value = 1;\n",
  "src/features/cart/line.ts": "export const value = 1;\n",
  "src/features/catalog/card.ts": "export const value = 1;\n",
};

interface Case {
  name: string;
  file: string;
  code: string;
  rule: string | null;
}

const reexport = (from: string) => `export { value } from "${from}";\n`;
const boundary = "boundaries/dependencies";

const cases: Case[] = [
  { name: "ui -> ui", file: "src/ui/a.ts", code: reexport("@/ui/button"), rule: null },
  { name: "ui -> domain", file: "src/ui/b.ts", code: reexport("@/domain/money"), rule: boundary },
  { name: "ui -> server, relative path", file: "src/ui/c.ts", code: reexport("../server/db"), rule: boundary },
  { name: "domain -> server", file: "src/domain/a.ts", code: reexport("@/server/db"), rule: boundary },
  { name: "domain -> react", file: "src/domain/b.ts", code: `export { useState } from "react";\n`, rule: "no-restricted-imports" },
  { name: "domain -> Date.now", file: "src/domain/c.ts", code: "export const now = Date.now();\n", rule: "no-restricted-properties" },
  { name: "feature -> own files", file: "src/features/cart/a.ts", code: reexport("@/features/cart/line"), rule: null },
  { name: "feature -> other feature", file: "src/features/cart/b.ts", code: reexport("@/features/catalog/card"), rule: boundary },
  { name: "feature -> three, static", file: "src/features/cart/c.ts", code: reexport("@/three/viewer"), rule: boundary },
  { name: "feature -> three, dynamic", file: "src/features/cart/d.ts", code: `export const load = () => import("@/three/viewer");\n`, rule: null },
  { name: "file outside every layer", file: "src/misc/a.ts", code: "export const value = 1;\n", rule: "boundaries/no-unknown-files" },
];

let root: string;
let eslint: ESLint;
const previousCwd = process.cwd();

async function write(file: string, content: string) {
  const full = path.join(root, file);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, content);
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "veld-boundaries-"));
  await write("tsconfig.json", JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }));
  for (const [file, content] of Object.entries(targets)) await write(file, content);
  for (const { file, code } of cases) await write(file, code);
  // eslint-plugin-boundaries resolves element patterns against process.cwd().
  process.chdir(root);
  eslint = new ESLint({
    cwd: root,
    overrideConfigFile: configFile,
    overrideConfig: {
      settings: { "import/resolver": { typescript: { project: path.join(root, "tsconfig.json") } } },
    },
  });
});

afterAll(async () => {
  process.chdir(previousCwd);
  await rm(root, { recursive: true, force: true });
});

describe("layer boundaries", () => {
  it.each(cases)("$name", async ({ file, rule }) => {
    const [result] = await eslint.lintFiles([file]);
    const rules = (result?.messages ?? []).map((message) => message.ruleId);

    if (rule === null) expect(rules).toEqual([]);
    else expect(rules).toContain(rule);
  });
});
