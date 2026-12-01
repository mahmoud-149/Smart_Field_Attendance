import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { eventsApi } from '@/api';
import { Card, KeyValue, PageHeader, Toolbar } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput, SelectField, TextArea } from '@/components/ui/Fields';
import { Banner, Spinner } from '@/components/ui/Feedback';
import { StatusBadge, humanize } from '@/components/ui/Badge';
import { useAllSites, useDebounced, usePageSize } from '@/hooks/useData';
import { fieldErrors, useAction } from '@/hooks/useMutationToast';
import { formatDateTime } from '@/utils/time';
import type { EventRow } from '@/types/api';
import type { ReviewStatus } from '@/types/models';

const TYPES = ['MOCK_LOCATION', 'FAILED_LIVENESS', 'MISSED_REPORTING_WINDOW', 'REPORTED_VEHICLE_FAULT', 'OUTSIDE_GEOFENCE', 'MISSING_CHECKOUT'];
const ORDER: ReviewStatus[] = ['NEW', 'IN_REVIEW', 'REVIEWED', 'RESOLVED'];

const relatedLink = (e: EventRow) => {
  switch (e.relatedEntityType) {
    case 'ATTENDANCE_RECORD': return `/attendance?search=${e.relatedEntityId}`;
    case 'MAINTENANCE_ALERT': return '/maintenance';
    case 'REPORT_WINDOW': return '/shift-reports?tab=missed';
    case 'SHIFT_REPORT': return `/shift-reports/${e.relatedEntityId}`;
    default: return null;
  }
};

export default function FlaggedEventsPage() {
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = usePageSize();
  const sites = useAllSites();
  const type = sp.get('type') ?? '';
  const status = sp.get('status') ?? '';
  const severity = sp.get('severity') ?? '';
  const siteId = sp.get('site') ?? '';
  const openId = sp.get('event');
  const setP = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); setPage(1); };
  const s = useDebounced(search);
  const q = useQuery({ queryKey: ['events', 'list', type, status, severity, siteId, s, page, pageSize], queryFn: () => eventsApi.list({ type: (type || undefined) as never, status: (status || undefined) as never, severity: (severity || undefined) as never, siteId: siteId || undefined, search: s, page, pageSize }), placeholderData: (p) => p });
  return (
    <>
      <PageHeader title="Flagged Events" subtitle="Suspicious or abnormal events. Review, add notes and resolve. Records are never deleted." />
      <Card pad={false}>
        <Toolbar>
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search description, worker, plate…" />
          <FilterSelect label="Filter by type" allLabel="All types" value={type} onChange={(v) => setP('type', v)} options={TYPES.map((x) => ({ value: x, label: humanize(x) }))} />
          <FilterSelect label="Filter by severity" allLabel="Any severity" value={severity} onChange={(v) => setP('severity', v)} options={['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((x) => ({ value: x, label: humanize(x) }))} />
          <FilterSelect label="Filter by review status" allLabel="Any review status" value={status} onChange={(v) => setP('status', v)} options={ORDER.map((x) => ({ value: x, label: humanize(x) }))} />
          <FilterSelect label="Filter by site" allLabel="All sites" value={siteId} onChange={(v) => setP('site', v)} options={(sites.data ?? []).map((x) => ({ value: x.id, label: x.name }))} />
        </Toolbar>
        <DataTable caption="Flagged events" rows={q.data?.items} rowKey={(r) => r.id} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()} onRowClick={(r) => setP('event', r.id)} page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage} empty={{ title: 'No flagged events', hint: 'Nothing matches these filters.' }}
          columns={[
            { key: 'id', header: 'Event ID', render: (r) => <span className="num font-medium">{r.id}</span> }, { key: 't', header: 'Event Type', render: (r) => humanize(r.type) },
            { key: 'rel', header: 'Related Worker / Site / Vehicle', hideBelow: 'md', render: (r) => <span className="text-xs">{[r.workerName, r.siteName, r.plateNumber].filter(Boolean).join(' · ') || '—'}</span> },
            { key: 'ts', header: 'Timestamp', render: (r) => <span className="num text-xs">{formatDateTime(r.occurredAt)}</span> }, { key: 'd', header: 'Description', hideBelow: 'lg', render: (r) => <span className="line-clamp-2 max-w-md">{r.description}</span> },
            { key: 'sv', header: 'Severity', render: (r) => <StatusBadge value={r.severity} /> }, { key: 'st', header: 'Review', render: (r) => <StatusBadge value={r.reviewStatus} /> },
            { key: 'rr', header: 'Related Record', hideBelow: 'lg', render: (r) => <span className="num text-xs">{r.relatedEntityId ?? '—'}</span> }, { key: 'n', header: 'Notes', className: 'text-right', hideBelow: 'md', render: (r) => <span className="num">{r.reviewNotes.length}</span> },
          ]} />
      </Card>
      <EventModal id={openId} onClose={() => setP('event', '')} />
    </>
  );
}

function EventModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['events', 'detail', id], queryFn: () => eventsApi.get(id!), enabled: !!id });
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const save = useAction(eventsApi.review, { success: 'Review saved.', invalidate: ['events', 'audit'], silentError: true, onSuccess: () => { setNote(''); setStatus(''); setErr({}); } });
  const e = q.data;
  const idx = e ? ORDER.indexOf(e.reviewStatus) : 0;
  const submit = async () => { setErr({}); try { await save.mutateAsync(e!.id, { status: (status || e!.reviewStatus) as ReviewStatus, note }); } catch (x) { setErr({ ...fieldErrors(x), _: x instanceof Error ? x.message : 'Failed.' }); } };
  const link = e ? relatedLink(e) : null;
  return (
    <Modal open={!!id} onClose={onClose} width="max-w-2xl" title={e ? `Event ${e.id}` : 'Flagged event'} footer={<><Button onClick={onClose}>Close</Button>{e && e.reviewStatus !== 'RESOLVED' && <Button variant="primary" loading={save.isPending} onClick={submit} disabled={!note.trim() && !status}>Save review</Button>}</>}>
      {q.isLoading || !e ? <Spinner /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><StatusBadge value={e.severity} /><StatusBadge value={e.reviewStatus} /></div>
          <KeyValue items={[{ label: 'Event type', value: humanize(e.type) }, { label: 'Timestamp', value: formatDateTime(e.occurredAt, { seconds: true }) },
            { label: 'Worker', value: e.workerId ? <Link className="hover:underline" to={`/workforce/${e.workerId}`}>{e.workerName}</Link> : '—' }, { label: 'Site', value: e.siteId ? <Link className="hover:underline" to={`/sites/${e.siteId}`}>{e.siteName}</Link> : '—' },
            { label: 'Vehicle', value: e.vehicleId ? <Link className="hover:underline" to={`/fleet/${e.vehicleId}`}>{e.plateNumber}</Link> : '—' }, { label: 'Related record', value: link ? <Link className="num text-brand hover:underline" to={link}>{e.relatedEntityType?.replace(/_/g, ' ').toLowerCase()} {e.relatedEntityId}</Link> : '—' },
            { label: 'Reviewed by', value: e.reviewedBy ?? '—' }, { label: 'Reviewed at', value: formatDateTime(e.reviewedAt) }]} />
          <div><div className="text-xs text-ink-mute">Description</div><p className="mt-0.5 text-sm">{e.description}</p></div>
          <section><h3 className="mb-2 text-sm font-semibold">Review notes ({e.reviewNotes.length})</h3>
            {e.reviewNotes.length === 0 ? <p className="text-sm text-ink-soft">No notes yet.</p> : <ul className="space-y-2">{e.reviewNotes.map((n) => <li key={n.id} className="rounded-md border p-3 text-sm"><div className="num mb-1 text-xs text-ink-mute">{formatDateTime(n.at)} · {n.by}</div>{n.text}</li>)}</ul>}
          </section>
          {e.reviewStatus === 'RESOLVED' ? <Banner tone="ok">This event is resolved. Its history is preserved and cannot be reopened or deleted.</Banner> : (
            <div className="space-y-3 rounded-md border p-3">
              <TextArea label="Add review note" value={note} onChange={(x) => setNote(x.target.value)} error={err.note} />
              <SelectField label="Change status" placeholder={`Keep ${humanize(e.reviewStatus).toLowerCase()}`} value={status} onChange={(x) => setStatus(x.target.value)} options={ORDER.filter((_, i) => i > idx).map((x) => ({ value: x, label: x === 'REVIEWED' ? 'Mark as reviewed' : x === 'RESOLVED' ? 'Resolve' : humanize(x) }))} />
              {err._ && !err.note && <p role="alert" className="text-sm text-bad">{err._}</p>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
