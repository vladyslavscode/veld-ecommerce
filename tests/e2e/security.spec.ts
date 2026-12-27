import { expect, test, type Page } from "@playwright/test";

/** Every block the browser reports, on any page this context opens. */
async function watchPolicy(page: Page): Promise<string[]> {
  const blocked: string[] = [];
  await page.exposeFunction("reportBlocked", (what: string) => blocked.push(what));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      void (window as unknown as { reportBlocked(what: string): void }).reportBlocked(
        `${event.violatedDirective} ${event.blockedURI}`,
      );
    });
  });
  return blocked;
}

test("every response carries the security headers", async ({ request }) => {
  for (const path of ["/", "/shop", "/api/health", "/order/some-token"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"], path).toContain("default-src 'self'");
    expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"], path).not.toContain("unsafe-eval");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["strict-transport-security"], path).toContain("max-age=");
  }
  const order = (await request.get("/order/some-token")).headers();
  expect(order["referrer-policy"]).toBe("no-referrer");
  expect(order["x-robots-tag"]).toBe("noindex");
});

test("the content security policy blocks nothing the store needs, 3D included", async ({ page }) => {
  const blocked = await watchPolicy(page);
  for (const path of ["/", "/shop", "/product/80mm-f28-standard", "/compare?sku=BK-66-BLK", "/checkout"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  await page.goto("/configure");
  await page.getByRole("button", { name: "View in 3D" }).click();
  // The first 3D view compiles its shaders, which on a CI runner happens on the CPU.
  await expect(page.getByRole("button", { name: "Turn left" })).toBeVisible({ timeout: 20_000 });
  expect(blocked).toEqual([]);
});

test("health answers, and maintenance is closed without its secret", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(await health.json()).toEqual({ data: { status: "ok" } });
  const cron = await request.get("/api/cron/maintenance", { headers: { Authorization: "Bearer " } });
  expect(cron.status()).toBe(404);
});

test("a web vital is accepted from this site only, without a query or a token", async ({ request, baseURL }) => {
  const vital = { name: "LCP", value: 900, rating: "good", path: "/shop" };
  const send = (data: unknown, origin = baseURL!) => request.post("/api/vitals", { data, headers: { Origin: origin } });
  expect((await send(vital)).status()).toBe(204);
  expect((await send({ ...vital, path: "/shop?q=a@example.com" })).status()).toBe(400);
  expect((await send(vital, "https://elsewhere.example")).status()).toBe(403);
});

test("a client that keeps hammering is told to wait, and others are not", async ({ request, baseURL }) => {
  // An address of its own, so the other tests keep their allowance.
  const buy = (address: string) =>
    request.post("/api/checkout/buy-now", {
      form: { sku: "NOPE" },
      headers: { Origin: baseURL!, "X-Forwarded-For": address },
      maxRedirects: 0,
    });
  let refused = 0;
  for (let i = 0; i < 40 && refused === 0; i += 1) {
    const response = await buy("203.0.113.50");
    if (response.status() === 429) {
      refused = i;
      expect(response.headers()["retry-after"]).toMatch(/^\d+$/);
      expect(await response.json()).toMatchObject({ error: { code: "RATE_LIMITED" } });
    }
  }
  // The window may turn once while counting, which only makes this later.
  expect(refused).toBeGreaterThanOrEqual(30);
  expect((await buy("203.0.113.51")).status()).toBe(404);
});
