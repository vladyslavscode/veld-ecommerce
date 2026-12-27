import { expect, test } from "@playwright/test";

import { serveWith, type Server } from "./server";

// The stock, drop and cart tables are gone; the catalog, which is all these pages
// cannot do without, still reads.
let server: Server;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  server = await serveWith(".data/e2e-partial", 3102, async (db) => {
    await db.exec("alter table inventory rename to inventory_gone; alter table drops rename to drops_gone; alter table carts rename to carts_gone;");
  });
});

test.afterAll(() => server?.stop());

test("the home page does without the drops it cannot read", async ({ page }) => {
  await page.goto(server.url);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("img", { name: "M9 Body, black anodised" })).toBeVisible();
  await expect(page.getByRole("link", { name: /shop/i }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Limited runs" })).toHaveCount(0);
});

test("a comparison without stock levels says so and still compares", async ({ page }) => {
  await page.goto(`${server.url}/compare?sku=BK-66-BLK,BK-69-BLK`);
  await expect(page.getByText("Stock levels did not load")).toBeVisible();
  await expect(page.getByText("Availability unknown")).toHaveCount(2);
  await expect(page.getByRole("table").getByRole("rowheader", { name: "Format" })).toBeVisible();
});

test("a cart page that cannot be read at all offers to try again", async ({ page }) => {
  await page.context().addCookies([{ name: "veld_cart", value: crypto.randomUUID(), url: server.url }]);
  await page.goto(`${server.url}/cart`);
  await expect(page.getByRole("heading", { name: "The cart did not load" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("a drop page that cannot read its schedule offers to try again", async ({ page }) => {
  await page.goto(`${server.url}/drops/raw-brass-80`);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  // The header and footer are still there.
  await expect(page.getByRole("banner")).toBeVisible();
});
