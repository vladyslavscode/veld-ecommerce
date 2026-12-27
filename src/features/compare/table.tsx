import type { ReactNode } from "react";

import type { ComparisonRow } from "@/domain/comparison";

export interface CompareColumn {
  readonly key: string;
  readonly header: ReactNode;
}

/** Scrolls sideways on a narrow screen; the labels stay in view. */
export function CompareTable({ columns, rows }: { columns: readonly CompareColumn[]; rows: readonly ComparisonRow[] }) {
  return (
    <div role="region" aria-label="Comparison table" tabIndex={0} className="relative overflow-x-auto">
      <table className="w-full table-fixed border-collapse text-left" style={{ minWidth: `${7 + columns.length * 11}rem` }}>
        <caption className="sr-only">Products side by side</caption>
        <thead>
          <tr>
            <td className="sticky left-0 w-28 bg-canvas" />
            {columns.map((column) => (
              <th key={column.key} scope="col" className="p-2 align-top font-normal">
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-line">
              <th scope="row" className="sticky left-0 bg-canvas py-3 pr-2 align-top text-15 font-normal text-ink-3">
                {row.label}
              </th>
              {row.values.map((value, index) => (
                <td key={columns[index]?.key} className="type-spec p-2 py-3 align-top">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
