import type { Category } from "./catalog";
import { checkBuild, isBlocked, type BuildIssue, type BuildPart } from "./compatibility";

/** Render names of a camera's parts, the same names the product images carry. */
export interface BuildRenders {
  readonly body: string;
  readonly lens: string;
  readonly back: string;
  readonly finder?: string | undefined;
  /** The 4x5 field camera is put together differently from the box bodies. */
  readonly field: boolean;
}

/** The slots a camera cannot do without; the build discount needs all three. */
export const REQUIRED_SLOTS = ["body", "lens", "back"] as const satisfies readonly Category[];

/**
 * What would be wrong with `candidate` in place of the part of its category.
 * A part that already does not fit the body is ignored, so it cannot rule out
 * the replacements for the others. Bodies are never ruled out: choosing one is
 * how a new system is started.
 */
export function candidateIssues(selected: readonly BuildPart[], candidate: BuildPart): BuildIssue[] {
  const { category } = candidate.product;
  if (category === "body") return [];
  const others = selected.filter((part) => part.product.category !== category);
  const body = others.find((part) => part.product.category === "body");
  const fitting = body ? others.filter((part) => part === body || !isBlocked(checkBuild([body, part]))) : others;
  return checkBuild([...fitting, candidate]).filter((issue) => issue.parts.includes(candidate.variant.sku));
}

/** Why these parts are not one camera, or `null`. */
export function buildShapeError(parts: readonly BuildPart[]): string | null {
  const count = (category: Category) => parts.filter((part) => part.product.category === category).length;
  if (REQUIRED_SLOTS.some((category) => count(category) !== 1)) return "A build takes one body, one lens and one back.";
  if (count("viewfinder") > 1) return "A build takes one viewfinder.";
  return null;
}
