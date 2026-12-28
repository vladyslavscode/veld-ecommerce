// Targets from CLAUDE.md section 9: Lighthouse mobile (the default), median of 5 runs.
const origin = "http://localhost:3200";

const page = (path) => `${origin}${path}`;
const median = (options) => ["error", { aggregationMethod: "median", ...options }];

const everyPage = {
  "categories:accessibility": median({ minScore: 1 }),
  "categories:best-practices": median({ minScore: 1 }),
};
const indexed = { ...everyPage, "categories:seo": median({ minScore: 1 }) };
const speed = (performance) => ({
  "categories:performance": median({ minScore: performance }),
  "largest-contentful-paint": median({ maxNumericValue: 2000 }),
  "cumulative-layout-shift": median({ maxNumericValue: 0.02 }),
  "total-blocking-time": median({ maxNumericValue: 150 }),
});

// Lighthouse's 4x CPU slowdown assumes a machine of a certain speed. CI is
// calibrated to the one it runs on, with the formula of the calculator linked
// from Lighthouse's throttling guide, for a benchmarkIndex of 1300 or more:
// 3 + (benchmarkIndex - 1300) / 233. 2095 is the median of 70 runs on GitHub's
// ubuntu-latest (2026-12-28). Elsewhere the default stays.
// https://lighthouse-cpu-throttling-calculator.vercel.app/
const CI_BENCHMARK_INDEX = 2095;
const cpuSlowdownMultiplier = Math.round((3 + (CI_BENCHMARK_INDEX - 1300) / 233) * 10) / 10;

const matching = (paths) => `^${origin}(${paths.join("|")})$`;

module.exports = {
  ci: {
    collect: {
      url: ["/", "/shop", "/product/80mm-f28-standard", "/configure", "/drops/raw-brass-80", "/compare", "/cart"].map(page),
      numberOfRuns: 5,
      ...(process.env.CI && { settings: { throttling: { cpuSlowdownMultiplier } } }),
      startServerCommand: "npm run db:reset && npm run start -- --port 3200",
      startServerReadyPattern: "Ready in",
      startServerReadyTimeout: 120_000,
    },
    assert: {
      assertMatrix: [
        { matchingUrlPattern: matching(["/", "/shop", "/product/.*"]), assertions: { ...indexed, ...speed(0.95) } },
        // `noindex` pages (configure, cart) are outside the SEO target.
        { matchingUrlPattern: matching(["/configure"]), assertions: { ...everyPage, ...speed(0.9) } },
        { matchingUrlPattern: matching(["/drops/.*", "/compare"]), assertions: indexed },
        { matchingUrlPattern: matching(["/cart"]), assertions: { ...everyPage, ...speed(0.95) } },
      ],
    },
    upload: { target: "filesystem", outputDir: ".lighthouseci/reports" },
  },
};
