import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Read only: nothing here buys or holds stock that another test counts on.

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

const width = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

test("the home page leads to an open drop", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await expect(page.getByRole("img", { name: "M9 Body, black anodised" })).toBeVisible();
  await page.getByRole("link", { name: "Raw Brass 80mm" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Raw Brass 80mm" })).toBeVisible();
  // The home page left behind stays in the document, hidden.
  await expect(page.getByRole("article").getByText(/^Open until /)).toBeVisible();
  await expect(page.getByRole("timer")).toContainText(/Closes in \d+ d/);
  await expect(page.getByRole("main").getByRole("status")).toContainText("Limit of 2 per customer.");
  await expect(page.getByRole("button", { name: "Add to cart" })).toBeEnabled();
  await expectNoSeriousViolations(page);
  expect(errors).toEqual([]);
});

test("an upcoming drop is not on sale, whatever the clock on the device says", async ({ page }) => {
  const errors = collectErrors(page);
  await page.clock.install({ time: new Date("2099-01-01T00:00:00Z") });
  await page.goto("/drops/signal-yellow-m9");

  await expect(page.getByText(/^Opens \d/)).toBeVisible();
  await expect(page.getByRole("timer")).toContainText(/Opens in [67] d/);
  await expect(page.getByRole("button", { name: "Not on sale yet" })).toBeDisabled();
  await expectNoSeriousViolations(page);
  expect(errors).toEqual([]);

  await page.goto("/drops/no-such-drop");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
});

test("a comparison is built with links, lives in the URL and can show differences only", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/compare");
  await expect(page.getByRole("heading", { name: "Nothing to compare yet" })).toBeVisible();

  await page.getByRole("link", { name: "6x6 Roll Back" }).click();
  await expect(page).toHaveURL(/\/compare\?sku=BK-66-BLK$/);
  // From now on only the same category is offered.
  await expect(page.getByRole("link", { name: "M6 Body" })).toHaveCount(0);
  const second = page.getByRole("link", { name: "6x9 Roll Back", exact: true });
  await second.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/sku=BK-66-BLK,BK-69-BLK$/);

  const table = page.getByRole("table");
  await expect(table.getByRole("rowheader", { name: "Film" })).toBeVisible();
  await page.getByRole("link", { name: "Differences only" }).click();
  await expect(page).toHaveURL(/diff=1$/);
  await expect(table.getByRole("rowheader", { name: "Film" })).toHaveCount(0);
  await expect(table.getByRole("rowheader", { name: "Format" })).toBeVisible();
  await expectNoSeriousViolations(page);

  await page.getByRole("link", { name: "Remove 6x9 Roll Back" }).click();
  await expect(page).toHaveURL(/sku=BK-66-BLK&diff=1$/);
  await expect(table.getByRole("rowheader", { name: "Film" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a direct comparison URL says what it had to leave out", async ({ page }) => {
  await page.goto("/compare?sku=BD-M6-BLK,NOPE,BK-66-BLK,BD-M9-BLK");
  await expect(page.getByRole("columnheader")).toHaveCount(2);
  await expect(page.getByText("1 item in this link no longer exist")).toBeVisible();
  await expect(page.getByText("1 item from another category left out.")).toBeVisible();
});

test("the product page opens a comparison and its drop", async ({ page }) => {
  await page.goto("/product/80mm-f28-standard?sku=LN-80-BRS");
  await expect(page.getByRole("link", { name: "About this drop" })).toHaveAttribute("href", "/drops/raw-brass-80");
  await page.getByRole("link", { name: "Compare with others" }).click();
  await expect(page).toHaveURL(/\/compare\?sku=LN-80-BRS$/);
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const path of [
    "/",
    "/drops/raw-brass-80",
    "/drops/signal-yellow-m9",
    "/compare",
    "/compare?sku=LN-80-BLK,LN-150-BLK,LN-55-BLK,LN-75-BLK",
  ]) {
    test(`${path} does not overflow`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
      expect(await width(page)).toBeLessThanOrEqual(320);
    });
  }
});
