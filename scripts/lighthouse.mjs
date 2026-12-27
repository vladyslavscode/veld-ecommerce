// Runs Lighthouse CI against a fresh database of its own, with demo payments.
// Run `npm run build` first. Set CHROME_PATH if Chrome is not found.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

rmSync(".lighthouseci", { recursive: true, force: true });
const { status } = spawnSync("npx lhci autorun", {
  shell: true,
  stdio: "inherit",
  env: {
    ...process.env,
    PGLITE_DIR: ".data/lhci",
    DATABASE_URL: "",
    STRIPE_SECRET_KEY: "",
    STRIPE_PUBLISHABLE_KEY: "",
    STRIPE_WEBHOOK_SECRET: "",
  },
});
process.exit(status ?? 1);
