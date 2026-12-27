import { useId, type ComponentProps } from "react";

import { cx } from "@/lib/cx";

import { WarningIcon } from "./icons";

export function TextField({
  label,
  hint,
  error,
  className,
  ...props
}: Omit<ComponentProps<"input">, "id"> & { label: string; hint?: string; error?: string | undefined }) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = cx(hint && hintId, error && errorId);

  return (
    <div className={className}>
      <label htmlFor={id} className="block text-15 font-medium">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-13 text-ink-3">
          {hint}
        </p>
      )}
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className="mt-1 min-h-11 w-full rounded-control border border-control bg-surface px-3 text-17 aria-invalid:border-danger"
        {...props}
      />
      {error && (
        <p id={errorId} className="mt-1 flex items-center gap-2 text-15 text-danger">
          <WarningIcon />
          {error}
        </p>
      )}
    </div>
  );
}
