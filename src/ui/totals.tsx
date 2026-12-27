/** The breakdown under a cart or an order: term and amount, total set apart. */
export function Totals({
  rows,
  total,
}: {
  rows: readonly (readonly [string, string])[];
  total: readonly [string, string];
}) {
  return (
    <dl className="type-spec">
      {rows.map(([term, value]) => (
        <div key={term} className="flex justify-between gap-4 py-1">
          <dt className="text-ink-3">{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
      <div className="mt-2 flex justify-between gap-4 border-t border-line pt-2 text-21">
        <dt>{total[0]}</dt>
        <dd>{total[1]}</dd>
      </div>
    </dl>
  );
}
