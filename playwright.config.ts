import { defineConfig, devices } from "@playwright/test";

import { SOFTWARE_WEBGL_ARGS } from "./scripts/software-webgl.mjs";

const port = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      // Locally the installed Edge is used, so no browser download is needed.
      // CI runners have no graphics card, so there the 3D tests draw on the CPU.
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.CI ? { launchOptions: { args: SOFTWARE_WEBGL_ARGS } } : { channel: "msedge" }),
      },
    },
  ],
  webServer: {
    // A database of its own, recreated each run: the dev server holds the other one.
    command: `npm run db:reset && npm run start -- --port ${port}`,
    // Empty Stripe variables override .env.local: e2e always pays with the demo provider.
    env: { PGLITE_DIR: ".data/e2e", DATABASE_URL: "", APP_ORIGIN: "", SENTRY_DSN: "", STRIPE_SECRET_KEY: "", STRIPE_PUBLISHABLE_KEY: "", STRIPE_WEBHOOK_SECRET: "" },
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  },
});
