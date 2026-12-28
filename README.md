# VELD

**Concept project. No real products are sold.**

A storefront for a made-up maker of modular medium and large format film cameras. A customer assembles a system from a body, lens, film back, viewfinder and accessories; the store knows which parts fit together and says why the others do not.

## What is in it

- Catalog with search, filters and sorting, all held in the URL.
- A compatibility engine (mount, film format, image circle, viewfinder coverage) checked again on the server.
- A configurator with an optional 3D view, loaded only on request. Product images are rendered from the same parametric models.
- Cart with optimistic updates, idempotency keys, version conflicts and tab sync.
- Checkout with 15-minute stock reservations, a demo payment provider and Stripe test mode.
- Timed drops with per-customer limits, preorders, product comparison.
- Three regions (US, UK, EU) with their own prices, tax and shipping.

Stack: Next.js 16 (App Router, Cache Components, React Compiler), React 19, TypeScript, Tailwind CSS 4, Radix, TanStack Query, nuqs, Zod, Drizzle, PGlite or Postgres, three.js, Vitest, fast-check, Playwright, axe, Lighthouse CI.

## Run it

Node 22 or newer.

```sh
npm ci
npm run dev
```

The first start creates and seeds a local database in `.data/`. `npm run db:reset` rebuilds it and moves the drop dates to today.

A production build reads the catalog from the database, so set it up first:

```sh
npm run db:setup
npm run build
npm run start
```

A local database folder can be open in one process only: stop `npm run dev` before building, or give the build another folder with `PGLITE_DIR`.

All settings are optional and listed in [.env.example](.env.example).

## Checks

`npm audit` reported 0 vulnerabilities on 2026-12-27.

| Command | What it does |
|---|---|
| `npm run check` | types, lint (including layer boundaries), unit and integration tests |
| `npm run size` | bundle budgets, after `build` |
| `npm run test:e2e` | Playwright and axe, after `build` |
| `npm run lhci` | Lighthouse mobile, 5 runs per page, after `build` |
| `node scripts/measure.ts <url>` | interaction latency and 3D frame rate against a running server |

CI (`.github/workflows/ci.yml`) runs these on every push to `main`. Its runners have no graphics card, so there the end-to-end tests draw WebGL on the CPU with SwiftShader; `node scripts/webgl-report.mjs` prints what a browser has.

**The Lighthouse job in CI is not reliably green.** It uses Lighthouse's default 4x CPU slowdown, and its total blocking time limit of 150 ms fails in some runs on GitHub's shared runners (3 of the 4 runs from `67ef539` to `b7928a2`, 2026-12-28; the last one by 0.5 ms on one page), on pages that did not change between runs too. `node scripts/lighthouse-report.mjs` prints every run with the runner's `benchmarkIndex` and the slowdown.

Calibrating the slowdown to the runner was tried and reverted. The formula of the [calculator](https://lighthouse-cpu-throttling-calculator.vercel.app/) linked from Lighthouse's throttling guide gave 6.4x for a median `benchmarkIndex` of 2095 (70 runs), which is stricter: in [`4206df2`](https://github.com/vladyslavscode/veld-ecommerce/actions/runs/52275727915) total blocking time was over the limit on 5 pages and performance under 0.95 on 2. That run's machine scored 3812, so one fixed number does not fit these runners. The development machine scores about 3300, for which the same formula also asks for more than 4x: the table above is optimistic by that measure.

`tests/integration/postgres.test.ts` runs concurrent checkouts against a real server when `TEST_DATABASE_URL` names a test database (it is wiped). Without it the file is skipped.

## Measured

Lab measurements on a developer machine, not field data and not a deployment. Measured 2026-12-27 unless a section says otherwise on an Intel Core i5-12400F with 16 GB RAM, Windows 11, Node 26.15.1, production build served from `localhost` with a local PGlite database.

### Lighthouse 13.9.0

`npm run lhci`: mobile preset with simulated throttling, headless Chrome 159, median of 5 runs.

| Page | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| `/` | 100 | 100 | 100 | 100 | 1.06 s | 0.000 | 29 ms |
| `/shop` | 100 | 100 | 100 | 100 | 1.21 s | 0.000 | 33 ms |
| `/product/80mm-f28-standard` | 100 | 100 | 100 | 100 | 1.06 s | 0.000 | 31 ms |
| `/configure` | 100 | 100 | 100 | n/a | 1.21 s | 0.000 | 27 ms |
| `/drops/raw-brass-80` | 100 | 100 | 100 | 100 | 1.06 s | 0.000 | 53 ms |
| `/compare` | 100 | 100 | 100 | 100 | 0.76 s | 0.000 | 26 ms |
| `/cart`, empty | 100 | 100 | 100 | n/a | 0.76 s | 0.000 | 26 ms |

These Lighthouse figures are from 2026-12-28. A cart with three items, 11 runs with its cookie, measured 2026-12-27: LCP 0.76 to 0.77 s, CLS up to 0.001.

`/configure` and `/cart` are `noindex`, so an SEO score does not apply to them.

**Streamed pages hold their first paint.** React shows streamed content no sooner than 300 ms after a frame that was drawn without it, so a shell painted a few milliseconds early cost about a second of lab LCP: 3 to 4 runs in 11 landed at 2.1 to 2.6 s. The catalog, product, configurator and drop pages now ask the browser to wait for their main content (`<link rel="expect">`, `src/ui/first-paint.tsx`). In 11 runs each afterwards, at most one run per page was still above 2.0 s. The price: on a full page load in a browser that supports it, the loading skeleton is not painted, and a slow database shows as a longer blank screen.

### Interaction latency and 3D

`node scripts/measure.ts http://localhost:3300`: Chrome in a window, Pixel 7 viewport.

| Interaction, 4x CPU throttle | Worst per run, median of 5 |
|---|---|
| Open the filters and filter the catalog | 32 ms |
| Add to cart, change quantity | 24 ms |
| Change a part in the configurator | 32 ms |

| 3D view while dragging for 5 s | Frames per second |
|---|---|
| No throttle | 239 |
| 4x CPU throttle | 84 |

The frames were drawn by a desktop NVIDIA GeForce RTX 3050. No phone was measured.

### Bundle size

`npm run size`, gzip.

| Route or asset | Size | Budget |
|---|---|---|
| Home, compare: first-load JS | 154.4 kB | 185 / 195 kB |
| Catalog: first-load JS | 167.8 kB | 185 kB |
| Product: first-load JS | 190.5 kB | 195 kB |
| Cart: first-load JS | 193.4 kB | 195 kB |
| Drop: first-load JS | 191.1 kB | 195 kB |
| Checkout: first-load JS (without Stripe.js) | 183.0 kB | 205 kB |
| Configurator: first-load JS | 198.1 kB | 200 kB |
| 3D chunk, on demand | 154.0 kB | 250 kB |
| CSS | 6.6 kB | 20 kB |
| Preloaded fonts | 90.1 kB | 100 kB |

### Accessibility

axe reports no serious or critical violations on the pages the end-to-end tests visit. The path from a catalog filter to a paid order is tested with the keyboard alone, and layouts are checked at 320 px wide and at a 200% zoom equivalent. No screen reader session has been done.

## Deploying

A demo runs on Vercel at <https://veld-ecommerce.vercel.app>. To deploy it:

1. Set `DATABASE_URL` (Neon or another Postgres), then run `npm run db:setup` against it. Migrations are not applied by the running server.
2. Set `APP_ORIGIN` to the public address before the build: canonical links and the origin check use it.
3. Put it behind a proxy that sets `x-real-ip` or appends to `x-forwarded-for`; the rate limits rely on it. Vercel does.
4. Set `CRON_SECRET` (random, at least 16 characters) and have `GET /api/cron/maintenance` called with `Authorization: Bearer <secret>` at least daily.
5. `GET /api/health` answers 200 when the database does.

### Daily maintenance

`vercel.json` schedules the call for 03:00 UTC. Vercel sends the header itself when `CRON_SECRET` is set for the Production environment; without the variable, or with a wrong one, the route answers 404. It runs only for production deployments. On the Hobby plan a job can run once a day, at any moment within its hour, and a failed run is not retried ([Vercel docs](https://vercel.com/docs/cron-jobs/usage-and-pricing), read 2026-12-28).

Each run frees expired holds, reconciles lost webhooks, deletes unpaid orders older than a day once the provider confirms no money can still arrive, returns the stock of demo sales older than a day and deletes orders and carts older than 30 days. Running it twice does no harm. With a daily schedule, a demo sale can therefore hold its stock for up to about two days.

Without Stripe keys anyone can place a "paid" demo order. Rate limits and the give-back of stock keep that from emptying the store for long; drop dates are fixed at seeding and need a reseed once they pass.

Checked on the deployment on 2026-12-28:

- The pages `/`, `/shop`, a product page, `/configure`, a drop page, `/compare` and `/cart` answered 200, as did `/api/health`, `/api/availability` and `/api/cart`. Canonical links point to the public address.
- The cron job is listed in Vercel as active, at 03:00 UTC.
- The maintenance route answered 404 without a secret and with a wrong one.
- A manual run from Vercel's Cron Jobs page (**Run**, which needs no secret from you) answered 200 and logged `maintenance.done` with every counter at 0: there was nothing old enough to clean, so returning stock has not been seen on the deployment.
- No scheduled run had happened yet.

## Limitations

- Stripe test mode has not been run against Stripe itself. Its tests use stand-in responses.
- The concurrency tests run in CI against PostgreSQL 17 (GitHub Actions); the development machine has no Postgres. Neon (PostgreSQL 18.7) was tried once, on 2026-12-28, from a local dev server: `npm run db:setup` seeded it, and one configured camera went from cart to paid order through a declined and then an approved demo payment. Concurrent checkouts have not been run against Neon.
- A single Lighthouse run of a streamed page can still miss the 2.0 s LCP target; the checks use the median of 5.
- The Content Security Policy allows inline scripts. Nonces would make every page render per request.
- Rate limits are per client address. They slow down scripts; they do not stop a botnet, and a drop limit can be passed with another email.
- No accounts, no admin, no emails. An order is opened by its secret link, which also appears in the host's access logs.
- Tax and shipping are demonstrations. US figures are state base rates only, compared with a non-official compilation. A real store needs a tax service.
- The name VELD has not been checked as a trademark.
