import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

const stock = (page: Page) => page.getByRole("main").getByRole("status");

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

test("a card leads to the product and a version is chosen with the keyboard", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/shop/lenses");
  await page.getByRole("link", { name: "80mm f/2.8 Standard" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "80mm f/2.8 Standard" })).toBeVisible();
  await expect(page.getByRole("img", { name: "80mm f/2.8 Standard, black" })).toBeVisible();
  await expect(stock(page)).toContainText("In stock");

  const brass = page.getByRole("navigation", { name: "Finish" }).getByRole("link", { name: /Raw brass/ });
  await brass.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\?sku=LN-80-BRS$/);
  await expect(brass).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("img", { name: "80mm f/2.8 Standard, raw brass" })).toBeVisible();
  await expect(stock(page)).toContainText("Drop open");
  await expect(stock(page)).toContainText("Limit of 2 per customer.");
  await expect(page.getByRole("definition").filter({ hasText: "LN-80-BRS" })).toBeVisible();
  await expectNoSeriousViolations(page);
  expect(errors).toEqual([]);
});

for (const [path, status] of [
  ["/product/f45-field-body?sku=BD-F45-SLV", "Preorder, ships from"],
  ["/product/m9-body?sku=BD-M9-YEL", "Drops"],
  ["/product/150mm-f4-portrait?sku=LN-150-SLV", "Sold out"],
  ["/product/instant-back-4x5", "Held in checkouts"],
  ["/product/75mm-f35-compact?sku=LN-75-SLV", "Low stock, 2 left"],
] as const) {
  test(`${path} opens as "${status}"`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(path);
    await expect(stock(page)).toContainText(status);
    expect(errors).toEqual([]);
  });
}

test("a preorder says when it ships and that it is charged at once", async ({ page }) => {
  await page.goto("/product/f45-field-body?sku=BD-F45-SLV");
  await expect(stock(page)).toContainText(/Ships between .+ Charged in full when you order\./);
  await expect(page.getByRole("button", { name: "Preorder" })).toBeEnabled();
});

test("an unknown version falls back to the first, an unknown product is not found", async ({ page }) => {
  await page.goto("/product/m6-body?sku=%25nope");
  await expect(page.getByRole("img", { name: "M6 Body, black anodised" })).toBeVisible();

  await page.goto("/product/no-such-camera");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
});

test("stock is refreshed while the page is open, and a failure keeps the last answer", async ({ page }) => {
  await page.clock.install();
  let answer: "sold" | "broken" = "sold";
  await page.route("**/api/availability**", (route) =>
    answer === "sold"
      ? route.fulfill({ json: { data: { "BD-M6-BLK": { status: "sold_out" }, "BD-M6-SLV": { status: "in_stock" } } } })
      : route.fulfill({ status: 503, json: {} }),
  );
  await page.goto("/product/m6-body");
  await expect(stock(page)).toContainText("In stock");

  // "In stock" is in the server's HTML, so the page may not be refreshing yet.
  // The clock moves again until it is.
  await expect(async () => {
    await page.clock.runFor(31_000);
    await expect(stock(page)).toContainText("Sold out", { timeout: 1_000 });
  }).toPass();

  answer = "broken";
  await page.clock.runFor(35_000);
  await expect(stock(page)).toContainText("Stock could not be refreshed.");
  await expect(stock(page)).toContainText("Sold out");

  answer = "sold";
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(stock(page)).not.toContainText("could not be refreshed");
});

test("the availability API validates and answers", async ({ request }) => {
  const found = await request.get("/api/availability?skus=LN-150-SLV,NOPE");
  expect(await found.json()).toEqual({ data: { "LN-150-SLV": { status: "sold_out" } } });
  expect(found.headers()["cache-control"]).toBe("no-store");

  const invalid = await request.get("/api/availability");
  expect(invalid.status()).toBe(400);
  expect(await invalid.json()).toMatchObject({ error: { code: "VALIDATION", requestId: expect.any(String) } });
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("price and action stay at the bottom and nothing overflows", async ({ page }) => {
    await page.goto("/product/f45-field-body");
    const action = page.getByRole("button", { name: "Add to cart" });
    await expect(action).toBeInViewport();
    await page.mouse.wheel(0, 4000);
    await expect(action).toBeInViewport();
    await expect(page.getByText("Concept project. No real products are sold.")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
