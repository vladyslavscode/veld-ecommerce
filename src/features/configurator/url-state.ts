// A build is its URL. Unknown or missing SKUs fall back to the defaults.
import { createLoader, parseAsArrayOf, parseAsString, type inferParserType } from "nuqs/server";

/** The order of the keys is the order of the parameters in the URL. */
export const buildParsers = {
  body: parseAsString,
  lens: parseAsString,
  back: parseAsString,
  finder: parseAsString,
  extra: parseAsArrayOf(parseAsString).withDefault([]),
};

export type BuildState = inferParserType<typeof buildParsers>;

export const loadBuildState = createLoader(buildParsers);

/** A build with no warnings, shown before anything is chosen. */
export const DEFAULT_BUILD = { body: "BD-M9-BLK", lens: "LN-80-BLK", back: "BK-66-BLK" } as const;
