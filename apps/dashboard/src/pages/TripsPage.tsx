import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { sessionsApi } from '@/api';
import { Card, PageHeader, Tabs, Toolbar } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput } from '@/components/ui/Fields';
import { OriginBadge, StatusBadge } from '@/components/ui/Badge';
import { Spinner, ErrorState } from '@/components/ui/Feedback';
import { InspectionCard } from '@/components/domain/InspectionCard';
import { SessionDetailModal } from '@/components/domain/SessionDetailModal';
import { EndSessionModal, StartSessionModal } from '@/components/domain/SessionForms';
import { useDebounced, usePageSize } from '@/hooks/useData';
import { formatDateTime, formatDuration } from '@/utils/time';
import type { VehicleSessionRow } from '@/types/api';

type Tab = 'sessions' | 'inspections';

export default function TripsPage() {
  const [tab, setTab] = useState<Tab>('sessions');
  const [starting, setStarting] = useState(false);
  const [ending, setEnding] = useState<VehicleSessionRow | null>(null);
  const [open, setOpen] = useState<VehicleSessionRow | null>(null);
  return (
    <>
      <PageHeader title="Trips & Inspections" subtitle="Vehicle custody sessions, trip history and pre/post-trip inspections." actions={<Button variant="primary" onClick={() => setStarting(true)}><Plus className="h-4 w-4" aria-hidden />Start demo session</Button>} />
      <Tabs label="Trips sections" value={tab} onChange={setTab} tabs={[{ id: 'sessions', label: 'Vehicle sessions' }, { id: 'inspections', label: 'Inspection history' }]} />
      {tab === 'sessions' ? <Sessions onOpen={setOpen} onEnd={setEnding} /> : <Inspections />}
      <StartSessionModal open={starting} onClose={() => setStarting(false)} />
      <EndSessionModal session={ending} onClose={() => setEnding(null)} />
      <SessionDetailModal session={open} onClose={() => setOpen(null)} />
    </>
  );
}

function Sessions({ onOpen, onEnd }: { onOpen: (s: VehicleSessionRow) => void; onEnd: (s: VehicleSessionRow) => void }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = usePageSize();
  const s = useDebounced(search);
  const q = useQuery({ queryKey: ['sessions', 'list', s, status, page, pageSize], queryFn: () => sessionsApi.list({ search: s, status: (status || undefined) as never, page, pageSize }), placeholderData: (p) => p, refetchInterval: 15_000 });
  return (
    <Card pad={false}>
      <Toolbar>
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search plate, driver, session…" />
        <FilterSelect label="Filter by status" allLabel="Any status" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'COMPLETED', label: 'Completed' }]} />
      </Toolbar>
      <DataTable caption="Vehicle sessions" rows={q.data?.items} rowKey={(r) => r.id} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()} onRowClick={onOpen} page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage} empty={{ title: 'No sessions match' }}
        columns={[
          { key: 'id', header: 'Session ID', render: (r) => <span className="num font-medium">{r.id}</span> }, { key: 'v', header: 'Vehicle', render: (r) => <span className="num">{r.plateNumber}</span> }, { key: 'd', header: 'Driver', render: (r) => r.driverName },
          { key: 'a', header: 'Session Start', render: (r) => <span className="num text-xs">{formatDateTime(r.startedAt)}</span> }, { key: 'e', header: 'Session End', hideBelow: 'md', render: (r) => <span className="num text-xs">{r.endedAt ? formatDateTime(r.endedAt) : '—'}</span> },
          { key: 'sl', header: 'Start Location', hideBelow: 'lg', render: (r) => <span className="num text-xs">{r.startLocation.lat.toFixed(4)}, {r.startLocation.lng.toFixed(4)}</span> },
          { key: 'el', header: 'End Location', hideBelow: 'lg', render: (r) => (r.endLocation ? <span className="num text-xs">{r.endLocation.lat.toFixed(4)}, {r.endLocation.lng.toFixed(4)}</span> : '—') },
          { key: 'k', header: 'Distance', className: 'text-right', render: (r) => <span className="num">{r.distanceKm != null ? `${r.distanceKm} km` : '—'}</span> }, { key: 'du', header: 'Duration', hideBelow: 'md', render: (r) => (r.durationMs != null ? formatDuration(r.durationMs) : '—') },
          { key: 'o', header: 'Origin', hideBelow: 'lg', render: (r) => <OriginBadge origin={r.origin} /> }, { key: 'st', header: 'Status', render: (r) => <StatusBadge value={r.status} /> },
          { key: 'ac', header: 'Actions', render: (r) => <span onClick={(e) => e.stopPropagation()} className="flex gap-1"><Button size="sm" onClick={() => onOpen(r)}>Details</Button>{r.status === 'ACTIVE' && <Button size="sm" variant="primary" onClick={() => onEnd(r)}>Release</Button>}</span> },
        ]} />
    </Card>
  );
}

function Inspections() {
  const [type, setType] = useState('');
  const [issuesOnly, setIssuesOnly] = useState(false);
  const q = useQuery({ queryKey: ['sessions', 'inspections', type, issuesOnly], queryFn: () => sessionsApi.listInspections({ type: (type || undefined) as never, withIssues: issuesOnly || undefined }) });
  const [shown, setShown] = useState(10);
  return (
    <Card pad={false}>
      <Toolbar>
        <FilterSelect label="Inspection type" allLabel="Pre- and post-trip" value={type} onChange={setType} options={[{ value: 'PRE_TRIP', label: 'Pre-trip' }, { value: 'POST_TRIP', label: 'Post-trip' }]} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={issuesOnly} onChange={(e) => setIssuesOnly(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--c-brand))]" />Only with reported issues</label>
      </Toolbar>
      {q.isLoading ? <Spinner /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <div className="space-y-3 p-4">
          {(q.data ?? []).slice(0, shown).map((i) => <InspectionCard key={i.id} i={i} />)}
          {q.data?.length === 0 && <p className="py-8 text-center text-sm text-ink-soft">No inspections match.</p>}
          {(q.data?.length ?? 0) > shown && <div className="text-center"><Button onClick={() => setShown((n) => n + 10)}>Show more ({(q.data?.length ?? 0) - shown} left)</Button></div>}
        </div>
      )}
    </Card>
  );
}
