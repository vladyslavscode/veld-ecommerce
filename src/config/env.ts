import { z } from "zod";

const schema = z.object({
  /** Folder of the local PGlite database. */
  PGLITE_DIR: z.string().min(1).default(".data/pglite"),
});

/** Parsed on first import, so a bad value stops the process at start. */
export const env = schema.parse(process.env);
