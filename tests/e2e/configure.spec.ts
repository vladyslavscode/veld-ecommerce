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

/** Counts the scripts that carry the 3D renderer as the page fetches them. */
function watch3d(page: Page): { count: () => number } {
  let found = 0;
  page.on("response", async (response) => {
    if (!response.url().endsWith(".js")) return;
    const text = await response.text().catch(() => "");
    if (text.includes("WebGLRenderer")) found += 1;
  });
  return { count: () => found };
}

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

const summary = (page: Page) => page.getByRole("region", { name: "Your build" });
const group = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const addButton = (page: Page) => page.getByRole("button", { name: "Add build to cart" });

test("a starter build is priced, and no 3D code is fetched for it", async ({ page }) => {
  const errors = collectErrors(page);
  const three = watch3d(page);
  await page.goto("/configure");

  await expect(group(page, "Body").getByRole("radio", { name: "M9 Body" })).toBeChecked();
  await expect(summary(page).getByText("$3,828.50")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(three.count()).toBe(0);
  await expectNoSeriousViolations(page);
  expect(errors).toEqual([]);
});

test("3D loads on request, follows the choices and leaves them working", async ({ page }) => {
  const errors = collectErrors(page);
  const three = watch3d(page);
  await page.goto("/configure");
  await page.getByRole("button", { name: "View in 3D" }).click();

  // The first 3D view compiles its shaders, which on a CI runner happens on the CPU.
  await expect(page.getByRole("button", { name: "Turn left" })).toBeVisible({ timeout: 20_000 });
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("aria-hidden", "true");
  expect(three.count()).toBeGreaterThan(0);

  // The same canvas must survive the server rendering the next choice.
  await canvas.evaluate((node) => node.setAttribute("data-first", ""));
  await group(page, "Body").getByRole("radio", { name: "F45 Field Body" }).check();
  await expect(page).toHaveURL(/body=BD-F45-BLK/);
  await expect(addButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator("canvas[data-first]")).toBeVisible();
  await page.getByRole("button", { name: "Turn right" }).click();
  expect(errors).toEqual([]);
});

test("the URL restores a build and junk in it falls back to the defaults", async ({ page }) => {
  await page.goto("/configure?body=BD-F45-WAL&lens=LN-135-SLV&back=BK-69-BLK&finder=VF-PR-BLK&extra=AC-STRAP-TAN");
  await expect(group(page, "F45 Field Body version").getByRole("radio", { name: "Black with walnut grip" })).toBeChecked();
  await expect(group(page, "Lens").getByRole("radio", { name: "135mm f/5.6 Field" })).toBeChecked();
  await expect(group(page, "Leather Strap").getByRole("radio", { name: "Tan" })).toBeChecked();
  await expect(summary(page).getByRole("listitem")).toHaveCount(5);

  await page.goto("/configure?body=nope&lens=BD-M6-BLK&extra=,,x&finder=%3C");
  await expect(group(page, "Body").getByRole("radio", { name: "M9 Body" })).toBeChecked();
  await expect(group(page, "Viewfinder").getByRole("radio", { name: "No viewfinder" })).toBeChecked();
  await expect(summary(page).getByText("$3,828.50")).toBeVisible();
});

test("a part that does not fit stays visible with its reason, and a new body keeps the choices", async ({ page }) => {
  await page.goto("/configure");
  const wrong = group(page, "Lens").getByRole("radio", { name: "135mm f/5.6 Field" });
  await expect(wrong).toBeDisabled();
  await expect(wrong).toHaveAccessibleDescription(/V2 mount; M9 Body takes V1\. Choose a V1 lens\./);

  await group(page, "Body").getByRole("radio", { name: "F45 Field Body" }).check();
  await expect(group(page, "Lens").getByRole("radio", { name: "80mm f/2.8 Standard" })).toBeChecked();
  await expect(page.getByText("Change the parts that do not fit to add this build.")).toBeVisible();

  await group(page, "Lens").getByRole("radio", { name: "135mm f/5.6 Field" }).check();
  await group(page, "Film back").getByRole("radio", { name: /^6x9 Roll Back/ }).check();
  await expect(addButton(page)).not.toHaveAttribute("aria-disabled");
  await expectNoSeriousViolations(page);
});

test("choosing with the keyboard and adding the build puts a discounted set in the cart", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/configure");
  await group(page, "M9 Body version").getByRole("radio", { name: "Black anodised" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page).toHaveURL(/body=BD-M9-SLV/);
  await expect(summary(page).getByText("Silver")).toBeVisible();

  await addButton(page).focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Cart" });
  await expect(drawer.getByText("In a build")).toHaveCount(3);
  await expect(drawer.getByRole("definition").filter({ hasText: "−$201.50" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(addButton(page)).toBeFocused();
  expect(errors).toEqual([]);
});

test("on a narrow screen nothing overflows and the cart covers the buy bar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/configure");
  await expect(summary(page)).toBeVisible();
  expect(await page.evaluate(() => Math.round(document.documentElement.scrollWidth))).toBe(320);

  await addButton(page).click();
  await expect(page.getByRole("dialog", { name: "Cart" })).toBeVisible();
  // Polled: the panel slides in.
  const covered = () =>
    page.evaluate(() => {
      const bar = document.querySelector("[data-buy-bar]")?.getBoundingClientRect();
      if (!bar) return false;
      return document.elementFromPoint(bar.x + bar.width / 2, bar.y + bar.height / 2)?.closest("[role=dialog]") != null;
    });
  await expect.poll(covered).toBe(true);
});
