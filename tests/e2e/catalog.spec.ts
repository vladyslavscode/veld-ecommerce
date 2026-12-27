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

const names = (page: Page) => page.getByRole("article").getByRole("heading");
const search = (page: Page) => page.getByRole("searchbox", { name: "Search the catalog" });
const filter = (page: Page, name: string) => page.getByRole("checkbox", { name });
const announced = (page: Page) => page.getByTestId("result-count");
const query = (page: Page) => new URL(page.url()).search;

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

test("a URL restores the whole screen", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/shop/lenses?q=field&mount=V2&format=4x5&stock=in&sort=price-desc");

  await expect(page.getByRole("heading", { level: 1, name: "Lenses" })).toBeVisible();
  await expect(search(page)).toHaveValue("field");
  await expect(filter(page, "V2")).toBeChecked();
  await expect(filter(page, "V1")).not.toBeChecked();
  await expect(filter(page, "4x5")).toBeChecked();
  await expect(filter(page, "In stock")).toBeChecked();
  await expect(page.getByRole("combobox", { name: "Sort by" })).toHaveValue("price-desc");
  // 135mm "Field" and 90mm "Wide Field", dearest first.
  await expect(names(page)).toHaveText(["135mm f/5.6 Field", "90mm f/6.8 Wide Field"]);
  await expect(announced(page)).toHaveText("2 products");
  await expectNoSeriousViolations(page);
  expect(errors).toEqual([]);
});

test("junk in the URL is ignored", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/shop?sort=sideways&mount=V9&format=,,&stock=maybe&q=&page=-1&q=x&utm=%E0%A4%A");
  await expect(names(page)).toHaveCount(24);
  await expect(page.getByRole("combobox", { name: "Sort by" })).toHaveValue("featured");

  // A filter the category does not have cannot empty it.
  await page.goto("/shop/accessories?mount=V1&format=4x5");
  await expect(names(page)).toHaveCount(5);
  expect(errors).toEqual([]);
});

test("an unknown category is not found", async ({ page }) => {
  await page.goto("/shop/tripods");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
});

test("search, filters and sort are driven by the keyboard and written to the URL", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/shop");
  await expect(names(page)).toHaveCount(24);

  await search(page).focus();
  await page.keyboard.type("roll");
  await expect(names(page)).toHaveCount(3);
  await expect(announced(page)).toHaveText("3 products");
  await expect(search(page)).toBeFocused();

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await expect(names(page)).toHaveCount(24);
  expect(query(page)).toBe("");

  // Chosen in the reverse of the order they are written in.
  await filter(page, "In stock").focus();
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/stock=in/);
  await filter(page, "6x9").focus();
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/format=6x9/);
  await filter(page, "V2").focus();
  await page.keyboard.press("Space");
  await expect(filter(page, "V2")).toBeFocused();
  await expect(page).toHaveURL(/\?mount=V2&format=6x9&stock=in$/);
  await expect(announced(page)).toHaveText("4 products");

  await page.getByRole("combobox", { name: "Sort by" }).selectOption("price-asc");
  await expect(page).toHaveURL(/\?mount=V2&format=6x9&stock=in&sort=price-asc$/);
  await expect(names(page).first()).toHaveText("90mm f/6.8 Wide Field");

  await page.goBack();
  await expect(page).toHaveURL(/\?mount=V2&format=6x9&stock=in$/);
  await expect(page.getByRole("combobox", { name: "Sort by" })).toHaveValue("featured");

  // The other filters come along to a category that has them.
  await page.getByRole("navigation", { name: "Categories" }).getByRole("link", { name: "Lenses" }).click();
  await expect(page).toHaveURL(/\/shop\/lenses\?mount=V2&format=6x9&stock=in$/);
  await expect(page.getByRole("heading", { level: 1, name: "Lenses" })).toBeVisible();
  await expect(announced(page)).toHaveText("3 products");

  await page.reload();
  await expect(filter(page, "V2")).toBeChecked();
  await expect(names(page)).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("an empty result offers to remove the filter that causes it", async ({ page }) => {
  await page.goto("/shop?mount=V1&format=4x5");
  await expect(page.getByRole("heading", { name: "No products match" })).toBeVisible();
  await expect(announced(page)).toHaveText("0 products");

  await page.getByRole("link", { name: /^Remove mount V1/ }).click();
  await expect(page).toHaveURL(/\/shop\?format=4x5$/);
  await expect(names(page).first()).toBeVisible();
  await expect(filter(page, "V1")).not.toBeChecked();
});

test("a late answer to an older search does not replace a newer one", async ({ page }) => {
  await page.goto("/shop");
  await expect(names(page)).toHaveCount(24);

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let holding = false;
  await page.route(/[?&]q=strap(&|$)/, async (route) => {
    holding = true;
    await held;
    await route.continue().catch(() => {});
  });

  await search(page).fill("strap");
  await expect.poll(() => holding).toBe(true);
  await search(page).fill("roll");
  await expect(names(page)).toHaveCount(3);
  release();
  await page.waitForLoadState("networkidle");

  await expect(names(page)).toHaveCount(3);
  await expect(search(page)).toHaveValue("roll");
  await expect(page).toHaveURL(/q=roll$/);
});

test("prices follow the region", async ({ page }) => {
  await page.goto("/shop/bodies");
  await expect(page.getByText("$1,650")).toBeVisible();
  await page.getByRole("button", { name: /^Region:/ }).click();
  await page.getByRole("button", { name: /United Kingdom/ }).click();
  await expect(page.getByText("£1,390")).toBeVisible();
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("filters stay usable and nothing overflows", async ({ page }) => {
    await page.goto("/shop");
    await expect(names(page)).toHaveCount(24);

    // The filters wait behind a button, so the first product is on screen.
    await expect(filter(page, "4x5")).toBeHidden();
    await expect(page.getByRole("article").first()).toBeInViewport();
    const toggle = page.getByRole("button", { name: /^Filters/ });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    await filter(page, "4x5").check();
    await expect(page).toHaveURL(/format=4x5/);
    await expect(toggle).toHaveText("Filters (1)");
    // The results are dimmed while they are on their way.
    await expect(page.locator(".transition-opacity")).toHaveCSS("opacity", "1");
    await expectNoSeriousViolations(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
