// Runs scripts/db-setup.ts. Vite resolves the TypeScript and "@/" imports.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { runnerImport } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
process.chdir(root);
// The same file Next reads, so both use one database.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

await runnerImport(fileURLToPath(new URL("./db-setup.ts", import.meta.url)), {
  root,
  configFile: false,
  logLevel: "error",
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("../src", import.meta.url)),
      // Outside React's server build the real package throws on import.
      "server-only": fileURLToPath(new URL("../node_modules/server-only/empty.js", import.meta.url)),
    },
  },
});
