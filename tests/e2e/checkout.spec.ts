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
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const total = (page: Page) => page.getByRole("region", { name: "Your order" }).getByRole("definition").last();

// Bought by these tests, so it has stock to spare and no other test reads it.
const PLENTIFUL = "/product/cable-release";

async function addToCart(page: Page, path: string, button = "Add to cart") {
  await page.goto(path);
  await page.getByRole("button", { name: button }).click();
  await expect(drawer(page)).toBeVisible();
}

/** Contact and delivery for a US address, up to the payment step. */
async function fillIn(page: Page, email: string) {
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: "Continue to delivery" }).click();
  await page.getByRole("textbox", { name: "Full name" }).fill("Test Buyer");
  await page.getByRole("textbox", { name: "Street address" }).fill("1 Test Street");
  await page.getByRole("textbox", { name: "City" }).fill("Austin");
  await page.getByRole("textbox", { name: "ZIP code" }).fill("78701");
  await page.getByRole("combobox", { name: "State" }).selectOption("TX");
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page.getByRole("heading", { name: "Payment" })).toBeFocused();
}

const hold = (page: Page) => page.getByRole("button", { name: "Continue to payment" }).click();
const pay = (page: Page) => page.getByRole("button", { name: /^Pay \$/ });

test("a configured camera is bought with the keyboard alone", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("/configure");
  await page.getByRole("button", { name: /to cart$/i }).press("Enter");
  await expect(drawer(page)).toBeVisible();
  await drawer(page).getByRole("link", { name: "Checkout" }).press("Enter");
  await expect(heading(page, "Checkout")).toBeVisible();
  await expect(drawer(page)).toBeHidden();

  const email = page.getByRole("textbox", { name: "Email" });
  await email.focus();
  // An empty form points at the first field to fix.
  await page.keyboard.press("Enter");
  await expect(email).toHaveAccessibleDescription(/Enter an email address/);
  await page.keyboard.type("keyboard@example.com");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: "Delivery" })).toBeFocused();
  await page.keyboard.press("Tab");
  for (const value of ["Test Buyer", "1 Test Street", "", "Austin", "78701"]) {
    await page.keyboard.type(value);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.type("TX");
  // Enter on a list does not send a form; the button after it does.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Payment" })).toBeFocused();
  await expect(page.getByRole("region", { name: "Your order" })).toContainText("Complete build, 5% off");
  await expect(page.getByRole("region", { name: "Your order" })).toContainText("Sales tax");
  const shown = await total(page).textContent();
  await expectNoSeriousViolations(page);

  await page.getByRole("button", { name: "Continue to payment" }).press("Enter");
  await expect(page.getByText(/Your items are held until/)).toBeVisible();
  await pay(page).press("Enter");

  await expect(heading(page, "Order confirmed")).toBeVisible();
  await expect(page.getByRole("definition").last()).toHaveText(shown!);
  await expect(headerCart(page)).toHaveAccessibleName("Cart");
  await expectNoSeriousViolations(page);
  expect(errors).toEqual([]);

  await page.reload();
  await expect(heading(page, "Order confirmed")).toBeVisible();
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { name: "Your cart is empty" })).toBeVisible();
});

test("a declined payment charges nothing and can be tried again", async ({ page }) => {
  await addToCart(page, PLENTIFUL);
  await page.goto("/checkout");
  await fillIn(page, "declined@example.com");
  await hold(page);

  await page.getByRole("button", { name: "Simulate a declined card" }).click();
  await expect(page.getByText("The payment was declined and nothing was charged.")).toBeVisible();
  await expect(headerCart(page)).toHaveAccessibleName("Cart 1 item");

  await pay(page).click();
  await expect(heading(page, "Order confirmed")).toBeVisible();
});

test("a total the server does not agree with has to be accepted first", async ({ page }) => {
  await addToCart(page, PLENTIFUL);
  await page.goto("/checkout");
  await fillIn(page, "price@example.com");

  // Stands for a price that changed after the page showed it.
  let tamper = true;
  await page.route("**/api/checkout", (route) => {
    const data = route.request().postDataJSON() as Record<string, unknown>;
    return route.continue(tamper ? { postData: JSON.stringify({ ...data, expectedTotal: 100 }) } : {});
  });
  await hold(page);
  await expect(page.getByText(/^The total changed from \$[\d,.]+ to \$[\d,.]+\.$/)).toBeVisible();
  await expect(page.getByText(/Your items are held until/)).toBeHidden();

  tamper = false;
  await page.getByRole("button", { name: /^Accept \$[\d,.]+ and continue$/ }).click();
  await expect(page.getByText(/Your items are held until/)).toBeVisible();
});

test("a cart changed in another tab is shown again before anything is held", async ({ page, context }) => {
  await addToCart(page, PLENTIFUL);
  await page.goto("/checkout");
  await fillIn(page, "tabs@example.com");

  const other = await context.newPage();
  await other.goto("/cart");
  await other.getByRole("button", { name: /^Increase quantity/ }).click();
  await expect(other.getByText("Quantity: 2")).toBeVisible();

  await hold(page);
  await expect(page.getByText("The cart changed while you were here.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your order" })).toContainText("Quantity 2");
  await hold(page);
  await expect(page.getByText(/Your items are held until/)).toBeVisible();
});

test("an attempt replaced in another tab cannot be paid", async ({ page, context }) => {
  await addToCart(page, PLENTIFUL);
  await page.goto("/checkout");
  await fillIn(page, "older@example.com");
  await hold(page);
  await expect(pay(page)).toBeVisible();

  const other = await context.newPage();
  await other.goto("/checkout");
  await fillIn(other, "newer@example.com");
  await hold(other);
  await expect(pay(other)).toBeVisible();

  await pay(page).click();
  await expect(page.getByText("This payment attempt is no longer open.")).toBeVisible();
  await pay(other).click();
  await expect(heading(other, "Order confirmed")).toBeVisible();
});

test("typed details survive a reload", async ({ page }) => {
  await addToCart(page, PLENTIFUL);
  await page.goto("/checkout");
  await fillIn(page, "reload@example.com");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("reload@example.com");
});

test("buy now leaves the cart as it was", async ({ page }) => {
  await addToCart(page, PLENTIFUL);
  await page.goto("/product/leather-strap");
  await page.getByRole("button", { name: "Buy now" }).click();

  await expect(page).toHaveURL(/\/checkout\?buy=1$/);
  const order = page.getByRole("region", { name: "Your order" });
  await expect(order).toContainText("Leather Strap");
  await expect(order).not.toContainText("Cable Release");
  await fillIn(page, "buynow@example.com");
  await hold(page);
  await pay(page).click();

  await expect(heading(page, "Order confirmed")).toBeVisible();
  await expect(headerCart(page)).toHaveAccessibleName("Cart 1 item");
});

test("a preorder says it is charged now, before payment", async ({ page }) => {
  await addToCart(page, "/product/f45-field-body?sku=BD-F45-SLV", "Preorder");
  await page.goto("/checkout");
  await fillIn(page, "preorder@example.com");
  await expect(page.getByText("Preorder items are charged now, in full")).toBeVisible();
  await expect(page.getByText(/^Preorder, ships \d/)).toBeVisible();
});

test("an unknown order link finds nothing", async ({ page }) => {
  await page.goto("/order/not-a-real-token");
  await expect(page.getByText(/not found|could not be found/i).first()).toBeVisible();
});

test("payment endpoints refuse other sites and unsigned events", async ({ request, baseURL }) => {
  const origin = { Origin: "https://elsewhere.example" };
  const start = await request.post("/api/checkout", { data: {}, headers: origin });
  expect(start.status()).toBe(403);
  const demo = await request.post("/api/checkout/demo", { data: {}, headers: origin });
  expect(demo.status()).toBe(403);
  const buy = await request.post("/api/checkout/buy-now", { form: { sku: "AC-CABLE-30" }, headers: origin });
  expect(buy.status()).toBe(403);
  // Without Stripe keys there is no webhook to forge.
  const hook = await request.post("/api/webhooks/stripe", { data: {}, headers: { Origin: baseURL! } });
  expect(hook.status()).toBe(404);
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("checkout and the order page fit the screen", async ({ page }) => {
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    await addToCart(page, PLENTIFUL);
    await page.goto("/checkout");
    await fillIn(page, "narrow@example.com");
    expect(await width()).toBeLessThanOrEqual(320);
    await hold(page);
    await pay(page).click();
    await expect(heading(page, "Order confirmed")).toBeVisible();
    expect(await width()).toBeLessThanOrEqual(320);
  });
});
