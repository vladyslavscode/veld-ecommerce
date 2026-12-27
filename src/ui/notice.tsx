import type { ReactNode } from "react";

import { cx } from "@/lib/cx";

import { CheckIcon, InfoIcon, WarningIcon } from "./icons";

type Tone = "info" | "success" | "warn" | "danger";

const tones = {
  info: { style: "border-l-link text-link", Icon: InfoIcon },
  success: { style: "border-l-ok text-ok", Icon: CheckIcon },
  warn: { style: "border-l-warn text-warn", Icon: WarningIcon },
  danger: { style: "border-l-danger text-danger", Icon: WarningIcon },
} as const;

/**
 * Inline message. `warn` covers the partial state: the page works, some data
 * does not. To announce a notice that appears later, put it in a live region.
 */
export function Notice({
  tone = "info",
  title,
  children,
  action,
}: {
  tone?: Tone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const { style, Icon } = tones[tone];

  return (
    <div className={cx("flex flex-wrap items-center gap-3 border border-l-4 border-line bg-surface p-3", style)}>
      <Icon />
      <div className="min-w-48 flex-1 text-ink">
        <p className="text-15 font-medium">{title}</p>
        {children && <div className="text-15 text-ink-2">{children}</div>}
      </div>
      {action}
    </div>
  );
}
