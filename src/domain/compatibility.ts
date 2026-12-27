import { frameDiagonal, type Category, type Format, type Product, type Sku, type Variant } from "./catalog";

export interface BuildPart {
  readonly product: Product;
  readonly variant: Variant;
}

export type IssueCode =
  | "MOUNT_MISMATCH"
  | "FORMAT_UNSUPPORTED"
  | "IMAGE_CIRCLE_TOO_SMALL"
  | "VIGNETTING_RISK"
  | "VIEWFINDER_COVERAGE";

export interface BuildIssue {
  readonly severity: "block" | "warn";
  readonly code: IssueCode;
  readonly parts: readonly Sku[];
  readonly reason: string;
  readonly fix?: string;
}

/** Image circle margin over the frame diagonal below which corners may darken. */
export const VIGNETTING_MARGIN = 0.05;

type PartOf<C extends Category> = BuildPart & { readonly product: Extract<Product, { category: C }> };

function ofCategory<C extends Category>(parts: readonly BuildPart[], category: C): PartOf<C>[] {
  return parts.filter((part): part is PartOf<C> => part.product.category === category);
}

export function angleOfViewDeg(focalLengthMm: number, format: Format): number {
  return (2 * Math.atan(frameDiagonal(format) / (2 * focalLengthMm)) * 180) / Math.PI;
}

export function checkBuild(parts: readonly BuildPart[]): BuildIssue[] {
  const issues: BuildIssue[] = [];
  const bodies = ofCategory(parts, "body");
  const lenses = ofCategory(parts, "lens");
  const backs = ofCategory(parts, "back");
  const finders = ofCategory(parts, "viewfinder");

  for (const body of bodies) {
    const { mount, formats } = body.product.compatibility;
    for (const lens of lenses) {
      if (lens.product.compatibility.mount === mount) continue;
      issues.push({
        severity: "block",
        code: "MOUNT_MISMATCH",
        parts: [body.variant.sku, lens.variant.sku],
        reason: `${lens.product.name} has a ${lens.product.compatibility.mount} mount; ${body.product.name} takes ${mount}.`,
        fix: `Choose a ${mount} lens.`,
      });
    }
    for (const back of backs) {
      const { format } = back.product.compatibility;
      if (formats.includes(format)) continue;
      issues.push({
        severity: "block",
        code: "FORMAT_UNSUPPORTED",
        parts: [body.variant.sku, back.variant.sku],
        reason: `${body.product.name} does not take a ${format} back.`,
        fix: `Choose a ${formats.join(" or ")} back.`,
      });
    }
  }

  for (const lens of lenses) {
    const { imageCircleMm, focalLengthMm } = lens.product.compatibility;
    const focal = lens.variant.options.focalLength ?? focalLengthMm;

    for (const back of backs) {
      const { format } = back.product.compatibility;
      const diagonal = frameDiagonal(format);
      const involved = [lens.variant.sku, back.variant.sku];

      if (imageCircleMm < diagonal) {
        issues.push({
          severity: "block",
          code: "IMAGE_CIRCLE_TOO_SMALL",
          parts: involved,
          reason: `The ${imageCircleMm} mm image circle does not cover the ${Math.ceil(diagonal)} mm diagonal of ${format}.`,
          fix: `Choose a smaller format or a lens that covers ${format}.`,
        });
      } else if (imageCircleMm < diagonal * (1 + VIGNETTING_MARGIN)) {
        issues.push({
          severity: "warn",
          code: "VIGNETTING_RISK",
          parts: involved,
          reason: `The ${imageCircleMm} mm image circle barely covers ${format}; corners may darken.`,
          fix: "Stop the lens down or choose a lens with a larger image circle.",
        });
      }

      const angle = angleOfViewDeg(focal, format);
      for (const finder of finders) {
        const { maxAngleDeg } = finder.product.compatibility;
        if (angle <= maxAngleDeg) continue;
        issues.push({
          severity: "warn",
          code: "VIEWFINDER_COVERAGE",
          parts: [lens.variant.sku, back.variant.sku, finder.variant.sku],
          reason: `${finder.product.name} shows ${maxAngleDeg}°; this lens on ${format} sees ${Math.round(angle)}°.`,
          fix: "Choose a wider viewfinder.",
        });
      }
    }
  }

  return issues;
}

export const isBlocked = (issues: readonly BuildIssue[]): boolean => issues.some((issue) => issue.severity === "block");
