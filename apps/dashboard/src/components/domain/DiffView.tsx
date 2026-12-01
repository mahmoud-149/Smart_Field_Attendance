/** Shows previous vs new value of an audit record, highlighting keys that changed. */
export function DiffView({ previous, next }: { previous: unknown; next: unknown }) {
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (previous == null && next == null) return <span className="text-ink-mute">No values recorded</span>;
  const keys = [...new Set([...(isObj(previous) ? Object.keys(previous) : []), ...(isObj(next) ? Object.keys(next) : [])])];
  if (!isObj(previous) && !isObj(next)) return <pre className="whitespace-pre-wrap text-xs">{JSON.stringify({ previous, new: next })}</pre>;
  const fmt = (v: unknown) => (v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return (
    <table className="w-full text-xs">
      <thead><tr className="text-left text-ink-mute"><th className="py-1 pr-3 font-medium">Field</th><th className="py-1 pr-3 font-medium">Previous</th><th className="py-1 font-medium">New</th></tr></thead>
      <tbody>
        {keys.map((k) => {
          const p = isObj(previous) ? previous[k] : undefined;
          const n = isObj(next) ? next[k] : undefined;
          const changed = JSON.stringify(p) !== JSON.stringify(n);
          return (
            <tr key={k} className={changed ? 'bg-warn-soft/60' : ''}>
              <td className="py-1 pr-3 font-medium">{k}</td><td className="num py-1 pr-3 text-ink-soft">{fmt(p)}</td><td className={`num py-1 ${changed ? 'font-semibold' : 'text-ink-soft'}`}>{fmt(n)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
