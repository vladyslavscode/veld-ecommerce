// Runs typecheck, lint and test in parallel and prints each output in one block.
import { spawn } from "node:child_process";

const tasks = ["typecheck", "lint", "test"];

const run = (task) =>
  new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(`npm run ${task}`, { shell: true, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => {
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      process.stdout.write(`\n=== ${task}: ${code === 0 ? "passed" : "FAILED"} (${seconds}s)\n${output}`);
      resolve(code === 0);
    });
  });

const results = await Promise.all(tasks.map(run));
process.exitCode = results.every(Boolean) ? 0 : 1;
