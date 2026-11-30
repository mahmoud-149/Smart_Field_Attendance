import { useMemo, useState } from 'react';
import { SearchInput } from '@/components/ui/Fields';
import { StatusBadge } from '@/components/ui/Badge';
import type { WorkerRow } from '@/types/api';

export interface Pick { userId: string; shiftGroup: string }

/** Multi-select list of workers with a shift-group chooser per selected worker. */
export function WorkerPicker({ workers, value, onChange, groups, currentSiteId }: { workers: WorkerRow[]; value: Pick[]; onChange: (v: Pick[]) => void; groups: string[]; currentSiteId?: string }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return workers.filter((w) => w.isActive && (!n || [w.fullName, w.id, w.jobTitle, w.department].some((x) => x.toLowerCase().includes(n))));
  }, [workers, q]);
  const sel = new Map(value.map((v) => [v.userId, v.shiftGroup]));
  const toggle = (id: string) => onChange(sel.has(id) ? value.filter((v) => v.userId !== id) : [...value, { userId: id, shiftGroup: groups[value.length % groups.length] ?? 'A' }]);
  const setGroup = (id: string, g: string) => onChange(value.map((v) => (v.userId === id ? { ...v, shiftGroup: g } : v)));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Filter workers…" label="Filter workers" />
        <span className="num text-xs text-ink-soft">{value.length} selected</span>
      </div>
      <ul className="max-h-72 divide-y overflow-y-auto rounded-md border" aria-label="Workers">
        {shown.length === 0 && <li className="p-4 text-center text-sm text-ink-soft">No active workers match.</li>}
        {shown.map((w) => {
          const on = sel.has(w.id);
          const others = w.assignedSiteNames.length && !w.assignedSiteIds.includes(currentSiteId ?? '') ? w.assignedSiteNames.join(', ') : '';
          return (
            <li key={w.id} className="flex items-center gap-3 px-3 py-2">
              <input id={`wp-${w.id}`} type="checkbox" checked={on} onChange={() => toggle(w.id)} className="h-4 w-4 accent-[rgb(var(--c-brand))]" />
              <label htmlFor={`wp-${w.id}`} className="min-w-0 flex-1 cursor-pointer">
                <span className="block truncate text-sm font-medium">{w.fullName} <span className="font-normal text-ink-mute">{w.id}</span></span>
                <span className="block truncate text-xs text-ink-mute">{w.jobTitle}{others ? ` · also at ${others}` : ''}</span>
              </label>
              {w.enrollmentStatus !== 'ENROLLED' && <StatusBadge value={w.enrollmentStatus} />}
              {on && (
                <select aria-label={`Shift group for ${w.fullName}`} value={sel.get(w.id)} onChange={(e) => setGroup(w.id, e.target.value)} className="input w-24 py-1">
                  {groups.map((g) => <option key={g} value={g}>Group {g}</option>)}
                </select>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
