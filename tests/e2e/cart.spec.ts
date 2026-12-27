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

async function expectNoSeriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

const headerCart = (page: Page) => page.getByRole("banner").getByRole("link", { name: /^Cart/ });
const drawer = (page: Page) => page.getByRole("dialog", { name: "Cart" });
const quantity = (page: Page) => page.getByText(/^Quantity: \d+$/);

async function addM6(page: Page) {
  await page.goto("/product/m6-body");
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(drawer(page)).toBeVisible();
}

test("adding with the keyboard opens the drawer and returns focus on close", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/product/m6-body");
  const add = page.getByRole("button", { name: "Add to cart" });
  await add.focus();
  await page.keyboard.press("Enter");

  await expect(drawer(page)).toBeVisible();
  await expect(drawer(page).getByRole("link", { name: "M6 Body" })).toBeVisible();
  await expect(drawer(page).getByText("Items in the cart are not reserved.")).toBeVisible();
  await expect(drawer(page).getByRole("definition").first()).toHaveText("$1,650");
  await expectNoSeriousViolations(page);

  await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeHidden();
  await expect(add).toBeFocused();
  await expect(headerCart(page)).toHaveAccessibleName("Cart 1 item");
  expect(errors).toEqual([]);
});

test("quantity, promo code and removal on the cart page survive a reload", async ({ page }) => {
  await addM6(page);
  await page.goto("/cart");
  const errors = collectErrors(page);
  await expect(quantity(page)).toHaveText("Quantity: 1");

  await page.getByRole("button", { name: "Increase quantity of M6 Body, Black anodised" }).click();
  await expect(quantity(page)).toHaveText("Quantity: 2");
  await expect(headerCart(page)).toHaveAccessibleName("Cart 2 items");

  await page.getByRole("textbox", { name: "Promo code" }).fill("film10");
  await page.keyboard.press("Enter");
  await expect(page.getByText("FILM10 applied")).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "−$330" })).toBeVisible();

  await page.reload();
  await expect(quantity(page)).toHaveText("Quantity: 2");
  await expect(page.getByText("FILM10 applied")).toBeVisible();
  await expectNoSeriousViolations(page);

  await page.getByRole("button", { name: "Remove M6 Body, Black anodised" }).click();
  await expect(page.getByRole("heading", { name: "Your cart is empty" })).toBeVisible();
  await expect(headerCart(page)).toHaveAccessibleName("Cart");
  expect(errors).toEqual([]);
});

test("an unknown code is refused and the cart stays", async ({ page }) => {
  await addM6(page);
  await drawer(page).getByRole("textbox", { name: "Promo code" }).fill("nope");
  await drawer(page).getByRole("button", { name: "Apply" }).click();
  await expect(drawer(page).getByRole("textbox", { name: "Promo code" })).toHaveAccessibleDescription(
    /That code does not exist\./,
  );
  await expect(quantity(page)).toHaveText("Quantity: 1");
});

test("the prices follow the region", async ({ page }) => {
  await addM6(page);
  await page.goto("/cart");
  await expect(page.getByRole("definition").first()).toHaveText("$1,650");
  await page.getByRole("button", { name: /^Region:/ }).click();
  await page.getByRole("button", { name: /United Kingdom/ }).click();
  await expect(page.getByRole("definition").first()).toContainText("£");
});

test("two tabs stay in step", async ({ page, context }) => {
  await addM6(page);
  await page.goto("/cart");
  const other = await context.newPage();
  await other.goto("/cart");
  await expect(quantity(other)).toHaveText("Quantity: 1");

  await page.getByRole("button", { name: /^Increase quantity/ }).click();
  await expect(quantity(other)).toHaveText("Quantity: 2");
  await expect(headerCart(other)).toHaveAccessibleName("Cart 2 items");

  await other.getByRole("button", { name: /^Remove M6/ }).click();
  await expect(page.getByRole("heading", { name: "Your cart is empty" })).toBeVisible();
});

test("a change made on an outdated cart is refused and the cart is shown as it is", async ({ page, context }) => {
  // Without the channel the first tab does not hear about the second.
  await page.addInitScript(() => Reflect.deleteProperty(window, "BroadcastChannel"));
  await addM6(page);
  await page.goto("/cart");
  await expect(quantity(page)).toHaveText("Quantity: 1");

  const other = await context.newPage();
  await other.goto("/cart");
  await other.getByRole("button", { name: /^Increase quantity/ }).click();
  await expect(quantity(other)).toHaveText("Quantity: 2");

  // Focusing the first tab would refetch; act before it does.
  await page.route("**/api/cart", (route) => (route.request().method() === "GET" ? route.abort() : route.continue()));
  await page.getByRole("button", { name: /^Remove M6/ }).click();
  await expect(page.getByText("The cart changed in another tab.")).toBeVisible();
  await expect(quantity(page)).toHaveText("Quantity: 2");
});

test("a change that cannot reach the server is undone and says so", async ({ page, context }) => {
  await addM6(page);
  await context.setOffline(true);
  await drawer(page).getByRole("button", { name: /^Increase quantity/ }).click();
  await expect(drawer(page).getByText("The cart was not changed. Check your connection")).toBeVisible();
  await expect(quantity(page)).toHaveText("Quantity: 1");
});

test("a preorder ships apart and is charged in full", async ({ page }) => {
  await addM6(page);
  await page.goto("/product/f45-field-body?sku=BD-F45-SLV");
  await page.getByRole("button", { name: "Preorder" }).click();
  await expect(drawer(page).getByText("Ships now")).toBeVisible();
  await expect(drawer(page).getByText(/^Preorder, ships \d/)).toBeVisible();
  await expect(drawer(page).getByText("charged in full")).toBeVisible();
});

test("a cart that cannot be read offers to try again", async ({ page }) => {
  let broken = true;
  await page.route("**/api/cart", (route) => (broken ? route.fulfill({ status: 500, json: {} }) : route.continue()));
  // The link opens the drawer once its script is in; before that it leads to the page.
  await page.goto("/shop", { waitUntil: "networkidle" });
  await page.getByRole("banner").getByRole("link", { name: /^Cart/ }).click();
  await expect(page.getByRole("heading", { name: "The cart did not load" })).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Your cart is empty" })).toBeVisible();
});

test("the cart page arrives with the cart and says when it cannot refresh it", async ({ page }) => {
  let broken = true;
  await page.route("**/api/cart", (route) => (broken ? route.fulfill({ status: 500, json: {} }) : route.continue()));
  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Your cart is empty" })).toBeVisible();
  await expect(page.getByText("The cart could not be refreshed.")).toBeVisible();
  broken = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("The cart could not be refreshed.")).toHaveCount(0);

  // The server renders it into the page itself, with the note about reservations.
  const html = await (await page.request.get("/cart")).text();
  expect(html).toContain("Your cart is empty");
  expect(html).toContain("Items in the cart are not reserved.");
});

test("a change made before the other tab has its scripts still reaches its header", async ({ page, context }) => {
  await addM6(page);
  const other = await context.newPage();
  // Holds the scripts back, so the page is only what the server rendered.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await other.route("**/_next/static/**/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await other.goto("/cart", { waitUntil: "commit" });
  await expect(headerCart(other)).toHaveAccessibleName("Cart 1 item");

  await page.goto("/cart");
  await page.getByRole("button", { name: /^Increase quantity/ }).click();
  await expect(quantity(page)).toHaveText("Quantity: 2");
  await expect(headerCart(page)).toHaveAccessibleName("Cart 2 items");

  release();
  await expect(quantity(other)).toHaveText("Quantity: 2");
  await expect(headerCart(other)).toHaveAccessibleName("Cart 2 items");
});

test("the API takes changes only from this site, with a key, and never a price", async ({ request, baseURL }) => {
  const data = { version: 0, action: { type: "add", sku: "BD-M6-BLK", qty: 1, price: 1 } };
  const key = { "Idempotency-Key": "e2e-request-1" };

  const foreign = await request.post("/api/cart", { data, headers: { ...key, Origin: "https://elsewhere.example" } });
  expect(foreign.status()).toBe(403);
  const unkeyed = await request.post("/api/cart", { data, headers: { Origin: baseURL! } });
  expect(unkeyed.status()).toBe(400);

  const added = await request.post("/api/cart", { data, headers: { ...key, Origin: baseURL! } });
  expect(await added.json()).toMatchObject({ data: { count: 1, subtotal: 165_000 } });
  expect(added.headers()["set-cookie"]).toMatch(/veld_cart=.+HttpOnly.*SameSite=lax/i);
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("the drawer and the page fit the screen", async ({ page }) => {
    await addM6(page);
    const box = await drawer(page).boundingBox();
    expect(Math.round(box!.width)).toBeLessThanOrEqual(320);
    await page.goto("/cart");
    await expect(quantity(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
