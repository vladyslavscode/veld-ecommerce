import { expect, test } from "@playwright/test";

import { serveWith, type Server } from "./server";

const OPENS_IN = 20_000;
const CLOSES_IN = 40_000;

let server: Server;
let opensAt = 0;

test.beforeAll(async () => {
  server = await serveWith(".data/e2e-clock", 3101, async (db) => {
    const now = Date.now();
    opensAt = now + OPENS_IN;
    await db.query("update drops set starts_at = $1, ends_at = $2 where slug = 'signal-yellow-m9'", [
      new Date(opensAt),
      new Date(now + CLOSES_IN),
    ]);
  });
});

test.afterAll(() => server?.stop());

test("a countdown reaching zero opens and then closes the drop without a reload", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${server.url}/drops/signal-yellow-m9`);
  expect(Date.now(), "the server started too slowly for this test to mean anything").toBeLessThan(opensAt);
  await expect(page.getByRole("button", { name: "Not on sale yet" })).toBeDisabled();
  await expect(page.getByRole("timer")).toContainText("Opens in");
  // Gone if the document is loaded again.
  await page.evaluate(() => document.body.setAttribute("data-same-document", ""));

  await expect(page.getByRole("button", { name: "Add to cart" })).toBeEnabled({ timeout: OPENS_IN + 15_000 });
  await expect(page.getByRole("article").getByText(/^Open until /)).toBeVisible();
  await expect(page.getByRole("timer")).toContainText("Closes in");

  await expect(page.getByText(/^This run is over\./)).toBeVisible({ timeout: CLOSES_IN });
  await expect(page.getByRole("button", { name: "Add to cart" })).toHaveCount(0);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-same-document", "");
});
