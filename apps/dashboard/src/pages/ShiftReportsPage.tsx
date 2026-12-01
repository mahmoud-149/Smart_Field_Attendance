import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { reportsApi } from '@/api';
import { Card, PageHeader, StatCard, Tabs, Toolbar } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput } from '@/components/ui/Fields';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Banner, ErrorState, Spinner, useConfirm } from '@/components/ui/Feedback';
import { reportColumns } from '@/components/domain/ReportsTable';
import { ReportSubmitModal } from '@/components/domain/ReportSubmitModal';
import { useAllSites, useDebounced, usePageSize } from '@/hooks/useData';
import { useAction } from '@/hooks/useMutationToast';
import { isMockMode } from '@/config';
import { formatDateTime, relativeTime } from '@/utils/time';
import type { WindowRow } from '@/types/api';

type Tab = 'overview' | 'windows' | 'archive' | 'incidents' | 'equipment' | 'missed';

export default function ShiftReportsPage() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'overview';
  const setTab = (t: Tab) => setSp({ tab: t }, { replace: true });
  const [submitFor, setSubmitFor] = useState<string | null>(null);
  const ov = useQuery({ queryKey: ['reports', 'overview'], queryFn: () => reportsApi.overview(), refetchInterval: 30_000 });
  return (
    <>
      <PageHeader title="Shift Reports" subtitle="A structured progress report is due at the end of every reporting window. Missing reports raise an alert and a flagged event." />
      <Tabs label="Shift report sections" value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'windows', label: 'Reporting windows', count: ov.data?.open }, { id: 'archive', label: 'Archive' }, { id: 'incidents', label: 'Incident reports', count: ov.data?.incidents }, { id: 'equipment', label: 'Equipment failures', count: ov.data?.equipmentFailures }, { id: 'missed', label: 'Missed reports', count: ov.data?.missed }]} />
      {tab === 'overview' && <Overview onSubmit={setSubmitFor} go={setTab} />}
      {tab === 'windows' && <Windows onSubmit={setSubmitFor} />}
      {tab === 'archive' && <Archive nav={nav} />}
      {tab === 'incidents' && <Highlight kind="incidents" />}
      {tab === 'equipment' && <Highlight kind="equipment" />}
      {tab === 'missed' && <Missed />}
      <ReportSubmitModal windowId={submitFor} onClose={() => setSubmitFor(null)} onDone={(id) => nav(`/shift-reports/${id}`)} />
    </>
  );
}

function WindowStateBadge({ w }: { w: WindowRow }) { return <StatusBadge value={w.state} />; }

function Overview({ onSubmit, go }: { onSubmit: (id: string) => void; go: (t: Tab) => void }) {
  const ov = useQuery({ queryKey: ['reports', 'overview'], queryFn: () => reportsApi.overview() });
  const open = useQuery({ queryKey: ['reports', 'windows', 'OPEN'], queryFn: () => reportsApi.windows({ state: 'OPEN' }) });
  if (ov.isLoading) return <Spinner />;
  if (ov.error || !ov.data) return <ErrorState error={ov.error} onRetry={() => ov.refetch()} />;
  const o = ov.data;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Open windows" value={o.open} tone={o.open ? 'warn' : undefined} /><StatCard label="Submitted today" value={o.submittedToday} tone="ok" /><StatCard label="Awaiting review" value={o.awaitingReview} />
        <StatCard label="Missed reports" value={o.missed} tone={o.missed ? 'bad' : undefined} /><StatCard label="With incidents" value={o.incidents} /><StatCard label="Equipment failures" value={o.equipmentFailures} />
      </div>
      <Card title="Reports due now" pad={false}>
        <DataTable caption="Open reporting windows" rows={open.data} loading={open.isLoading} error={open.error} rowKey={(w) => w.id} empty={{ title: 'No window is open', hint: 'All current reports have been submitted.' }}
          columns={windowColumns(onSubmit)} />
      </Card>
      <div className="flex gap-2"><Button size="sm" onClick={() => go('windows')}>All reporting windows</Button><Button size="sm" onClick={() => go('missed')}>Missed-report alerts</Button></div>
    </div>
  );
}

function windowColumns(onSubmit: (id: string) => void, onSimulate?: (w: WindowRow) => void) {
  return [
    { key: 's', header: 'Shift', render: (w: WindowRow) => <span><span className="num font-medium">{w.shiftIdentifier}</span><span className="block text-xs text-ink-mute">{w.siteName}</span></span> },
    { key: 'w', header: 'Reporting window', render: (w: WindowRow) => <span className="num text-xs">{formatDateTime(w.windowStart)} → {formatDateTime(w.windowEnd)}</span> },
    { key: 'd', header: 'Closes', hideBelow: 'md' as const, render: (w: WindowRow) => <span className="num text-xs">{relativeTime(w.windowEnd)}<span className="block text-ink-mute">grace to {formatDateTime(w.graceEndsAt)}</span></span> },
    { key: 'm', header: 'Manpower (verified)', className: 'text-right', render: (w: WindowRow) => <span className="num">{w.derivedManpower}</span> },
    { key: 'st', header: 'State', render: (w: WindowRow) => <WindowStateBadge w={w} /> },
    { key: 'a', header: 'Actions', render: (w: WindowRow) => (
      <span className="flex flex-wrap gap-1">
        {w.state === 'OPEN' && <Button size="sm" variant="primary" onClick={() => onSubmit(w.id)}>Submit report</Button>}
        {w.state === 'OPEN' && onSimulate && isMockMode() && <Button size="sm" variant="ochre" onClick={() => onSimulate(w)} title="Demo only">Simulate missed deadline</Button>}
        {w.state === 'SUBMITTED' && w.reportId && <Link className="text-sm text-brand hover:underline" to={`/shift-reports/${w.reportId}`}>View report</Link>}
        {w.state === 'MISSED' && <Link className="text-sm text-brand hover:underline" to="/flagged-events?type=MISSED_REPORTING_WINDOW">View alert</Link>}
      </span>) },
  ];
}

function Windows({ onSubmit }: { onSubmit: (id: string) => void }) {
  const confirm = useConfirm();
  const sites = useAllSites();
  const [siteId, setSiteId] = useState('');
  const [state, setState] = useState('');
  const q = useQuery({ queryKey: ['reports', 'windows', siteId, state], queryFn: () => reportsApi.windows({ siteId: siteId || undefined, state: (state || undefined) as never }) });
  const sim = useAction(reportsApi.simulateMissed, { success: 'Deadline simulated: window marked missed and a flagged event was raised (DEMO).', invalidate: ['reports', 'events', 'audit'] });
  const onSimulate = async (w: WindowRow) => {
    if (await confirm({ title: 'Simulate a missed deadline?', danger: true, confirmLabel: 'Simulate', message: <>This closes <strong>{w.shiftIdentifier}</strong> early as if no report arrived. It raises a missed-report alert and a flagged event. Use only to demonstrate the workflow.</> })) sim.mutate(w.id);
  };
  return (
    <Card pad={false} title="Reporting window monitoring">
      <Toolbar>
        <FilterSelect label="Filter by site" allLabel="All sites" value={siteId} onChange={setSiteId} options={(sites.data ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        <FilterSelect label="Filter by state" allLabel="Any state" value={state} onChange={setState} options={['OPEN', 'SUBMITTED', 'MISSED', 'UPCOMING'].map((s) => ({ value: s, label: s[0] + s.slice(1).toLowerCase() }))} />
      </Toolbar>
      {isMockMode() && <div className="p-3"><Banner tone="info">Windows follow each site's shift definition. Real windows that pass their deadline without a report are flagged automatically. “Simulate missed deadline” is a demo shortcut.</Banner></div>}
      <DataTable caption="Reporting windows" rows={q.data} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={(w) => w.id} columns={windowColumns(onSubmit, onSimulate)} empty={{ title: 'No windows', hint: 'Windows are generated from each active site\'s shift schedule.' }} />
    </Card>
  );
}

function Archive({ nav }: { nav: (to: string) => void }) {
  const sites = useAllSites();
  const [search, setSearch] = useState('');
  const [f, setF] = useState({ siteId: '', status: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const pageSize = usePageSize();
  const s = useDebounced(search);
  const filter = { search: s || undefined, siteId: f.siteId || undefined, status: (f.status || undefined) as never, from: f.from || undefined, to: f.to || undefined };
  const q = useQuery({ queryKey: ['reports', 'archive', filter, page, pageSize], queryFn: () => reportsApi.list({ ...filter, page, pageSize }), placeholderData: (p) => p });
  const set = (k: keyof typeof f, v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };
  return (
    <Card pad={false} title="Reports archive">
      <Toolbar>
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search shift, work, cause…" />
        <FilterSelect label="Filter by site" allLabel="All sites" value={f.siteId} onChange={(v) => set('siteId', v)} options={(sites.data ?? []).map((x) => ({ value: x.id, label: x.name }))} />
        <FilterSelect label="Filter by status" allLabel="Any status" value={f.status} onChange={(v) => set('status', v)} options={[{ value: 'SUBMITTED', label: 'Submitted' }, { value: 'REVIEWED', label: 'Reviewed' }]} />
        <label className="flex items-center gap-1.5 text-xs text-ink-soft">From<input type="date" aria-label="From date" className="input w-auto py-1.5" value={f.from} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="flex items-center gap-1.5 text-xs text-ink-soft">To<input type="date" aria-label="To date" className="input w-auto py-1.5" value={f.to} onChange={(e) => set('to', e.target.value)} /></label>
      </Toolbar>
      <DataTable caption="Shift reports archive" rows={q.data?.items} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()} rowKey={(r) => r.id} columns={reportColumns(true)} onRowClick={(r) => nav(`/shift-reports/${r.id}`)}
        page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage} empty={{ title: 'No reports found', hint: 'Adjust the filters.' }} />
    </Card>
  );
}

function Highlight({ kind }: { kind: 'incidents' | 'equipment' }) {
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['reports', kind], queryFn: () => reportsApi.list({ incidentsOnly: kind === 'incidents', equipmentFailuresOnly: kind === 'equipment', pageSize: 100 }) });
  return (
    <Card pad={false} title={kind === 'incidents' ? 'Incident and HSE reports' : 'Equipment failure reports'}>
      <DataTable caption={kind} rows={q.data?.items} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={(r) => r.id} onRowClick={(r) => nav(`/shift-reports/${r.id}`)}
        empty={{ title: kind === 'incidents' ? 'No incidents reported' : 'No equipment failures reported' }}
        columns={[
          { key: 's', header: 'Shift', render: (r) => <span><span className="num font-medium">{r.shiftIdentifier}</span><span className="block text-xs text-ink-mute">{r.siteName}</span></span> },
          { key: 'd', header: kind === 'incidents' ? 'Incidents / HSE' : 'Failed or degraded equipment', render: (r) => (
            <ul className="list-disc pl-4 text-xs">{kind === 'incidents' ? [...r.incidents.map((x) => <li key={x} className="text-bad">{x}</li>), ...r.hseEvents.map((x) => <li key={x}>{x}</li>)] : r.equipment.filter((e) => e.condition !== 'OPERATIONAL').map((e) => <li key={e.name}><Badge tone={e.condition === 'FAILED' ? 'bad' : 'warn'}>{e.condition.toLowerCase()}</Badge> {e.name}: {e.note}</li>)}</ul>) },
          { key: 'w', header: 'Submitted', render: (r) => <span className="num text-xs">{formatDateTime(r.submittedAt)}</span> }, { key: 'st', header: 'Status', render: (r) => <StatusBadge value={r.status} /> },
        ]} />
    </Card>
  );
}

function Missed() {
  const q = useQuery({ queryKey: ['reports', 'windows', 'MISSED'], queryFn: () => reportsApi.windows({ state: 'MISSED' }) });
  return (
    <Card pad={false} title="Missed-report alerts">
      <DataTable caption="Missed reports" rows={q.data} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={(w) => w.id} empty={{ title: 'No missed reports', hint: 'Every closed window has a report.' }}
        columns={[
          { key: 's', header: 'Shift', render: (w) => <span><span className="num font-medium">{w.shiftIdentifier}</span><span className="block text-xs text-ink-mute">{w.siteName}</span></span> },
          { key: 'w', header: 'Window closed', render: (w) => <span className="num text-xs">{formatDateTime(w.windowEnd)}</span> },
          { key: 'm', header: 'Manpower on site', className: 'text-right', render: (w) => <span className="num">{w.derivedManpower}</span> },
          { key: 'a', header: 'Management review', render: () => <Link className="text-sm text-brand hover:underline" to="/flagged-events?type=MISSED_REPORTING_WINDOW">Open flagged event</Link> },
        ]} />
    </Card>
  );
}
