import type { ReactNode } from "react";

/**
 * Built on the native `popover` attribute: the browser handles Escape, outside
 * clicks, focus order and `aria-expanded`, and no JavaScript is shipped.
 */
export function Popover({
  id,
  label,
  trigger,
  triggerClassName,
  children,
}: {
  id: string;
  label: string;
  trigger: ReactNode;
  triggerClassName?: string;
  children: ReactNode;
}) {
  return (
    <>
      <button type="button" popoverTarget={id} className={triggerClassName}>
        {trigger}
      </button>
      {/* No display utility here: it would override the browser's hidden state. */}
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        className="anchored-popover w-72 max-w-[calc(100vw-2rem)] border border-line bg-surface p-3 text-ink shadow-overlay"
      >
        {children}
      </div>
    </>
  );
}
