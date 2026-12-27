import { useId, type ReactNode } from "react";

export interface RadioOption {
  readonly value: string;
  readonly label: ReactNode;
  readonly detail?: string;
  /** Why the option cannot be chosen. It stays visible and keeps its reason. */
  readonly unavailable?: string;
  /** A concern that does not stop the choice. */
  readonly warning?: string;
}

export function RadioGroup({
  legend,
  name,
  options,
  defaultValue,
  value,
  onValueChange,
}: {
  legend: string;
  name: string;
  options: readonly RadioOption[];
  defaultValue?: string;
  /** With `onValueChange`, makes the group controlled. */
  value?: string;
  onValueChange?: (value: string) => void;
}) {
  const id = useId();

  return (
    <fieldset>
      <legend className="text-15 font-medium">{legend}</legend>
      <div className="mt-2 flex flex-col gap-2">
        {options.map((option) => {
          const noteId = `${id}-${option.value}`;
          const note = option.unavailable ?? option.detail ?? option.warning;
          return (
            <label
              key={option.value}
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-control bg-surface p-3 has-checked:border-ink has-checked:shadow-[inset_4px_0_0_var(--color-filter)] has-disabled:cursor-default has-disabled:bg-sunken"
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                {...(onValueChange
                  ? { checked: option.value === value, onChange: () => onValueChange(option.value) }
                  : { defaultChecked: option.value === defaultValue })}
                disabled={option.unavailable !== undefined}
                aria-describedby={note ? noteId : undefined}
                className="mt-1 size-4 accent-ink"
              />
              <span>
                <span className="block text-15">{option.label}</span>
                {note && (
                  <span id={noteId} className="block text-13 text-ink-3">
                    {option.unavailable ? (
                      <span className="text-danger">{option.unavailable}</span>
                    ) : (
                      <>
                        {option.detail}
                        {option.warning && <span className="block text-warn">{option.warning}</span>}
                      </>
                    )}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
