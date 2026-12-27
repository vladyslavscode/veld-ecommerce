// The whole catalog screen is described by the path and these query parameters.
// Parsing never fails: an unknown value means the default.
import { createLoader, createParser, createSerializer, parseAsStringLiteral, type inferParserType } from "nuqs/server";

import type { Category, Format, Mount } from "@/domain/catalog";

import { categoryPath } from "./categories";

export const MOUNTS = ["V1", "V2"] as const satisfies readonly Mount[];
export const FORMATS = ["6x6", "6x9", "4x5"] as const satisfies readonly Format[];
export const SORTS = [
  { value: "featured", label: "Featured" },
  { value: "price-asc", label: "Price, low to high" },
  { value: "price-desc", label: "Price, high to low" },
  { value: "name", label: "Name" },
] as const;

export type Sort = (typeof SORTS)[number]["value"];

export const MAX_QUERY_LENGTH = 60;

/** Comma separated, kept in the order of `allowed` so one selection has one URL. */
function listOf<T extends string>(allowed: readonly T[]) {
  const pick = (values: readonly string[]) => allowed.filter((value) => values.includes(value));
  return createParser<T[]>({
    parse: (raw) => {
      const found = pick(raw.split(","));
      return found.length > 0 ? found : null;
    },
    serialize: (values) => pick(values).join(","),
    eq: (a, b) => a.join() === b.join(),
  }).withDefault([]);
}

// Not trimmed here: that would swallow the space while someone is still typing.
const searchText = createParser({
  parse: (raw) => raw.slice(0, MAX_QUERY_LENGTH) || null,
  serialize: (value: string) => value,
}).withDefault("");

/** The order of the keys is the order of the parameters in the URL. */
export const catalogParsers = {
  q: searchText,
  mount: listOf(MOUNTS),
  format: listOf(FORMATS),
  stock: parseAsStringLiteral(["in"]),
  sort: parseAsStringLiteral(SORTS.map((sort) => sort.value)).withDefault("featured"),
};

export type CatalogState = inferParserType<typeof catalogParsers>;

export const loadCatalogState = createLoader(catalogParsers);

const serialize = createSerializer(catalogParsers);

const APPLIES: Record<"mount" | "format", readonly Category[]> = {
  mount: ["body", "lens"],
  format: ["body", "lens", "back"],
};

/** Whether a filter means anything in this category. Without one, all of them do. */
export const applies = (filter: keyof typeof APPLIES, category?: Category): boolean =>
  category === undefined || APPLIES[filter].includes(category);

/** Drops filters the category does not have, so they cannot silently empty it. */
export const stateFor = (state: CatalogState, category?: Category): CatalogState => ({
  ...state,
  mount: applies("mount", category) ? state.mount : [],
  format: applies("format", category) ? state.format : [],
});

export const catalogHref = (state: CatalogState, category?: Category): string =>
  serialize(categoryPath(category), stateFor(state, category));

export const EMPTY_FILTERS = { q: "", mount: [], format: [], stock: null } satisfies Partial<CatalogState>;

export const hasFilters = ({ q, mount, format, stock }: CatalogState): boolean =>
  q.trim() !== "" || mount.length > 0 || format.length > 0 || stock !== null;
