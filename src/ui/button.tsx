import type { ComponentProps } from "react";

import { cx } from "@/lib/cx";

type Variant = "primary" | "secondary" | "quiet";

const variants: Record<Variant, string> = {
  primary: "border-ink bg-ink text-canvas hover:bg-ink-2",
  secondary: "border-control bg-surface text-ink hover:border-ink",
  quiet: "border-transparent text-ink hover:bg-sunken",
};

/** Also used to make a link look like a button. */
export function buttonStyles(variant: Variant = "primary", className?: string): string {
  return cx(
    "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control border px-4 text-15 font-medium",
    "cursor-pointer transition-[background-color,border-color,transform] duration-(--duration-feedback) ease-mechanical active:translate-y-px",
    "disabled:cursor-default disabled:opacity-50 aria-disabled:cursor-default aria-disabled:opacity-50",
    variants[variant],
    className,
  );
}

export function Button({
  variant,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type={type} className={buttonStyles(variant, className)} {...props} />;
}
