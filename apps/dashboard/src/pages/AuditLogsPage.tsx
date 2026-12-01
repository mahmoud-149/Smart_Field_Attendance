import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { auditApi } from '@/api';
import { Card, PageHeader, Toolbar } from '@/components/ui/Layout';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput } from '@/components/ui/Fields';
import { Badge, humanize } from '@/components/ui/Badge';
import { Banner } from '@/components/ui/Feedback';
import { DiffView } from '@/components/domain/DiffView';
import { useDebounced, usePageSize } from '@/hooks/useData';
import { formatDateTime } from '@/utils/time';

export default function AuditLogsPage() {
  const [f, setF] = useState({ actorId: '', entityType: '', action: '', from: '', to: '' });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = usePageSize();
  const s = useDebounced(search);
  const facets = useQuery({ queryKey: ['audit', 'facets'], queryFn: () => auditApi.facets() });
  const set = (k: keyof typeof f, v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };
  const q = useQuery({ queryKey: ['audit', 'list', f, s, page, pageSize], queryFn: () => auditApi.list({ actorId: f.actorId || undefined, entityType: (f.entityType || undefined) as never, action: f.action || undefined, from: f.from || undefined, to: f.to || undefined, search: s, page, pageSize }), placeholderData: (p) => p });
  return (
    <>
      <PageHeader title="Audit Logs" subtitle="Append-only history of important actions, with previous and new values." />
      <div className="mb-4"><Banner tone="info">Audit records cannot be edited or deleted from the dashboard. “Reset demo data” in Settings rebuilds the log from the seed, which is a demo-only function and does not exist in api mode.</Banner></div>
      <Card pad={false}>
        <Toolbar>
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search description, entity ID…" />
          <FilterSelect label="Filter by actor" allLabel="Any actor" value={f.actorId} onChange={(v) => set('actorId', v)} options={(facets.data?.actors ?? []).map((a) => ({ value: a.id, label: a.name }))} />
          <FilterSelect label="Filter by entity type" allLabel="Any entity" value={f.entityType} onChange={(v) => set('entityType', v)} options={(facets.data?.entityTypes ?? []).map((a) => ({ value: a, label: humanize(a) }))} />
          <FilterSelect label="Filter by action" allLabel="Any action" value={f.action} onChange={(v) => set('action', v)} options={(facets.data?.actions ?? []).map((a) => ({ value: a, label: humanize(a) }))} />
          <label className="flex items-center gap-1.5 text-xs text-ink-soft">From<input type="date" aria-label="From date" className="input w-auto py-1.5" value={f.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="flex items-center gap-1.5 text-xs text-ink-soft">To<input type="date" aria-label="To date" className="input w-auto py-1.5" value={f.to} onChange={(e) => set('to', e.target.value)} /></label>
        </Toolbar>
        <DataTable caption="Audit log" rows={q.data?.items} rowKey={(r) => r.id} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()} page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage} empty={{ title: 'No audit records', hint: 'No entry matches these filters.' }}
          columns={[
            { key: 'id', header: 'Log ID', render: (r) => <span className="num font-medium">{r.id}</span> }, { key: 'ts', header: 'Timestamp', render: (r) => <span className="num text-xs">{formatDateTime(r.timestamp, { seconds: true })}</span> },
            { key: 'a', header: 'Actor', render: (r) => <span>{r.actorName}<span className="block text-xs text-ink-mute">{r.actorId}</span></span> }, { key: 'ac', header: 'Action', render: (r) => <Badge tone="brand">{humanize(r.action)}</Badge> },
            { key: 'e', header: 'Entity', hideBelow: 'md', render: (r) => <span className="text-xs">{humanize(r.entityType)}<span className="num block text-ink-mute">{r.entityId}</span></span> },
            { key: 'd', header: 'Description', render: (r) => (
              <div className="max-w-xl"><p>{r.description}</p>{(r.previousValue != null || r.newValue != null) && <details className="mt-1"><summary className="cursor-pointer text-xs text-brand">Previous / new values</summary><div className="mt-1 overflow-x-auto rounded bg-canvas p-2"><DiffView previous={r.previousValue} next={r.newValue} /></div></details>}</div>) },
          ]} />
      </Card>
    </>
  );
}
