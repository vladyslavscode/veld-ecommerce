// A comparison is its URL: `?sku=A,B&diff=1`. Unknown values are ignored.
import { createLoader, createSerializer, parseAsArrayOf, parseAsString, parseAsStringLiteral, type inferParserType } from "nuqs/server";

/** The order of the keys is the order of the parameters in the URL. */
const compareParsers = {
  sku: parseAsArrayOf(parseAsString).withDefault([]),
  diff: parseAsStringLiteral(["1"]),
};

export type CompareState = inferParserType<typeof compareParsers>;

export const loadCompareState = createLoader(compareParsers);

const serialize = createSerializer(compareParsers);

export const compareHref = (state: CompareState): string => serialize("/compare", state);
