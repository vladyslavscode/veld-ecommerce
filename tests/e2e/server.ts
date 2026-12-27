// A server of its own for a test that has to change the database under the store.
// It uses the build the main server runs, with another database folder.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";

import { PGlite } from "@electric-sql/pglite";

const environment = (dir: string) => ({
  ...process.env,
  PGLITE_DIR: dir,
  DATABASE_URL: "",
  APP_ORIGIN: "",
  SENTRY_DSN: "",
  STRIPE_SECRET_KEY: "",
  STRIPE_PUBLISHABLE_KEY: "",
  STRIPE_WEBHOOK_SECRET: "",
});

export interface Server {
  readonly url: string;
  stop(): Promise<void>;
}

/** Seeds `dir` afresh, lets `change` edit it, then serves it on `port`. */
export async function serveWith(dir: string, port: number, change: (db: PGlite) => Promise<void>): Promise<Server> {
  const env = environment(dir);
  const seeded = spawnSync(process.execPath, ["scripts/db.mjs", "--reset"], { env, encoding: "utf8" });
  if (seeded.status !== 0) throw new Error(`The database was not seeded: ${seeded.stderr}`);

  const db = new PGlite(dir);
  await change(db);
  await db.close();

  const child: ChildProcess = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--port", String(port)],
    { env, stdio: "ignore" },
  );
  const url = `http://localhost:${port}`;
  const stop = () =>
    new Promise<void>((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once("exit", () => resolve());
      child.kill();
    });

  for (let attempt = 0; attempt < 100; attempt += 1) {
    const answered = await fetch(`${url}/api/health`).then((response) => response.ok, () => false);
    if (answered) return { url, stop };
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  await stop();
  throw new Error(`No server on port ${port}.`);
}
