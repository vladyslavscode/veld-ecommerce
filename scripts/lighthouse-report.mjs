// Prints every Lighthouse run with the speed of the machine that made it.
// Total blocking time depends on that speed, so a failure needs it to be read.
import { existsSync, readdirSync, readFileSync } from "node:fs";

const folder = ".lighthouseci";
const files = existsSync(folder) ? readdirSync(folder).filter((name) => /^lhr-.*\.json$/.test(name)) : [];
for (const name of files.sort()) {
  const run = JSON.parse(readFileSync(`${folder}/${name}`, "utf8"));
  const value = (id) => Math.round(run.audits[id].numericValue);
  console.log(
    `${new URL(run.finalDisplayedUrl).pathname}  benchmark ${Math.round(run.environment.benchmarkIndex)}` +
      `  CPU slowdown ${run.configSettings.throttling.cpuSlowdownMultiplier}x` +
      `  LCP ${value("largest-contentful-paint")} ms  TBT ${value("total-blocking-time")} ms`,
  );
}
