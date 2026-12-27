import { useId, type ComponentProps } from "react";

import { WarningIcon } from "./icons";

/** A native select: the platform's own list, on phones too. */
export function SelectField({
  label,
  error,
  className,
  children,
  ...props
}: Omit<ComponentProps<"select">, "id"> & { label: string; error?: string | undefined }) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className={className}>
      <label htmlFor={id} className="block text-15 font-medium">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="mt-1 min-h-11 w-full rounded-control border border-control bg-surface px-3 text-17 aria-invalid:border-danger"
        {...props}
      >
        {children}
      </select>
      {error && (
        <p id={errorId} className="mt-1 flex items-center gap-2 text-15 text-danger">
          <WarningIcon />
          {error}
        </p>
      )}
    </div>
  );
}
