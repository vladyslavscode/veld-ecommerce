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

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

const region = (page: Page) => page.getByRole("button", { name: /^Region:/ });

for (const path of ["/shop", "/configure", "/cart", "/ui-kit"]) {
  test(`${path} has no console errors or serious axe violations`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(region(page)).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("an unknown address shows the not-found page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
});

test("the region is chosen with the keyboard and survives a reload", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/");
  await expect(region(page)).toHaveText(/US · USD/);

  await region(page).focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("dialog", { name: "Choose a region" });
  await expect(menu).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(region(page)).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(region(page)).toHaveText(/UK · GBP/);
  await expect(menu).toBeHidden();
  await expect(region(page)).toBeFocused();
  await expect(page.getByText("Region set to United Kingdom, prices in GBP.")).toBeAttached();

  await page.reload();
  await expect(region(page)).toHaveText(/UK · GBP/);
  expect(errors).toEqual([]);
});

test("a broken region cookie falls back to US", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "veld_region", value: "%%garbage", url: baseURL! }]);
  await page.goto("/");
  await expect(region(page)).toHaveText(/US · USD/);
});

test("a region change that cannot reach the server says so", async ({ page, context }) => {
  await page.goto("/");
  await region(page).click();
  await context.setOffline(true);
  await page.getByRole("button", { name: /United Kingdom/ }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await expect(region(page)).toHaveText(/US · USD/);
});

test("the skip link jumps past the header", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});

test("the drawer traps focus and gives it back", async ({ page }) => {
  await page.goto("/ui-kit");
  const trigger = page.getByRole("button", { name: "Open drawer" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Panel title" });
  await expect(drawer).toBeVisible();
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("Tab");
    expect(await drawer.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  }
  expect(await seriousViolations(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("a form error takes focus and an error state can be retried", async ({ page }) => {
  await page.goto("/ui-kit");
  await page.getByRole("button", { name: "Save" }).click();
  const email = page.getByRole("textbox", { name: "Email" });
  await expect(email).toBeFocused();
  await expect(email).toHaveAccessibleDescription(/Enter an email address/);

  await page.getByRole("button", { name: "Simulate a failure" }).click();
  await expect(page.getByRole("heading", { name: "Stock did not load" })).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: "Simulate a failure" })).toBeVisible();
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const path of ["/", "/shop", "/shop/lenses", "/shop?q=nothing-like-this&format=4x5", "/ui-kit"]) {
    test(`${path} does not scroll sideways`, async ({ page }) => {
      await page.goto(path);
      await expect(region(page)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    });
  }

  test("the region menu fits the screen", async ({ page }) => {
    await page.goto("/");
    await region(page).click();
    const box = await page.getByRole("dialog").boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  });
});
