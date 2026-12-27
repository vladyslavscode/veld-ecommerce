import type { ReactNode } from "react";

export function EmptyState({
  title,
  children,
  action,
  as: Heading = "h2",
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  as?: "h1" | "h2" | "h3";
}) {
  return (
    <div className="py-8">
      <Heading className="type-display text-28">{title}</Heading>
      <p className="mt-3 max-w-[66ch] text-ink-2">{children}</p>
      {action && <div className="mt-6 flex flex-wrap gap-3">{action}</div>}
    </div>
  );
}
