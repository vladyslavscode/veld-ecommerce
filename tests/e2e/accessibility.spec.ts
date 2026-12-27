import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

const PAGES = [
  "/",
  "/shop/lenses",
  "/product/80mm-f28-standard",
  "/configure",
  "/drops/raw-brass-80",
  "/compare?sku=LN-80-BLK,LN-150-BLK",
  "/cart",
  "/checkout",
];

async function ready(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
}

for (const path of PAGES) {
  test(`${path} has no serious axe violations`, async ({ page }) => {
    await ready(page, path);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
}

// A 1280x800 window zoomed to 200% lays out as 640x400 at twice the pixel density.
test.describe("at 200% zoom", () => {
  test.use({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 });

  for (const path of PAGES) {
    test(`${path} does not scroll sideways`, async ({ page }) => {
      await ready(page, path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640);
    });
  }
});

/** Tab only, as a keyboard user would: fails if the target cannot be reached. */
async function tabTo(page: Page, target: Locator, limit = 80) {
  for (let i = 0; i < limit; i += 1) {
    if (await target.evaluate((node) => node === document.activeElement).catch(() => false)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target, `not reached in ${limit} tabs`).toBeFocused();
}

test("from a filter to a paid order with the keyboard alone", async ({ page }) => {
  await page.goto("/shop");
  const inStock = page.getByRole("checkbox", { name: "In stock" });
  await tabTo(page, inStock);
  await page.keyboard.press("Space");
  await expect(page).toHaveURL(/stock=in/);

  // Bought by the checkout tests too, so it has stock to spare and nothing else reads it.
  const card = page.getByRole("article").getByRole("link", { name: /Cable Release/ });
  await tabTo(page, card);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Cable Release" })).toBeVisible();

  const add = page.getByRole("button", { name: "Add to cart" });
  await tabTo(page, add);
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Cart" });
  await expect(drawer).toBeVisible();
  await tabTo(page, drawer.getByRole("link", { name: "Checkout" }));
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { level: 1, name: "Checkout" })).toBeVisible();
  await tabTo(page, page.getByRole("textbox", { name: "Email" }));
  await page.keyboard.type("path@example.com");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Delivery" })).toBeFocused();
  await page.keyboard.press("Tab");
  for (const value of ["Test Buyer", "1 Test Street", "", "Austin", "78701"]) {
    await page.keyboard.type(value);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.type("TX");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Payment" })).toBeFocused();
  await tabTo(page, page.getByRole("button", { name: "Continue to payment" }));
  await page.keyboard.press("Enter");
  const pay = page.getByRole("button", { name: /^Pay \$/ });
  await expect(pay).toBeVisible();
  await tabTo(page, pay);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Order confirmed" })).toBeVisible();
  // Nothing of the address stays in the tab after payment.
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("veld-checkout"))).toBeNull();
});
