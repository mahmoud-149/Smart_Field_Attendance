import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { sitesApi, eventsApi, reportsApi } from '@/api';
import { Card, KeyValue, PageHeader, Tabs } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { DataTable } from '@/components/ui/DataTable';
import { Badge, StatusBadge, humanize } from '@/components/ui/Badge';
import { Banner, ErrorState, Spinner, useConfirm } from '@/components/ui/Feedback';
import { MapView } from '@/components/maps/MapView';
import { AttendanceTable } from '@/components/domain/AttendanceTable';
import { ReportsTable } from '@/components/domain/ReportsTable';
import { WorkerPicker, type Pick } from '@/components/domain/WorkerPicker';
import { DiffView } from '@/components/domain/DiffView';
import { useAllWorkers } from '@/hooks/useData';
import { useAction } from '@/hooks/useMutationToast';
import { formatDateTime, shiftsPerDay } from '@/utils/time';

type Tab = 'overview' | 'workforce' | 'attendance' | 'reports' | 'incidents' | 'history';

export default function SiteDetailPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>('overview');
  const [assignOpen, setAssignOpen] = useState(false);
  const q = useQuery({ queryKey: ['sites', 'detail', id], queryFn: () => sitesApi.get(id) });
  const setStatus = useAction(sitesApi.setStatus, { success: (s) => `${s.name} is now ${s.status.toLowerCase()}.`, invalidate: ['sites', 'audit', 'reports'] });

  if (q.isLoading) return <Spinner label="Loading site" />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data;
  const active = s.status === 'ACTIVE';
  const toggle = async () => {
    const ok = await confirm({ title: active ? `Deactivate ${s.name}?` : `Reactivate ${s.name}?`, danger: active, confirmLabel: active ? 'Deactivate site' : 'Reactivate site',
      message: active ? 'No new reporting windows will open and the mobile app will stop accepting check-ins here. History is kept and the change is audited.' : 'The site returns to service and reporting windows resume.' });
    if (ok) setStatus.mutate(s.id, active ? 'INACTIVE' : 'ACTIVE');
  };

  return (
    <>
      <PageHeader title={s.name} back={{ to: '/sites', label: 'All sites' }} subtitle={<span className="flex flex-wrap items-center gap-2"><span className="num">{s.id}</span><span>·</span><span>{s.locationLabel}</span><StatusBadge value={s.status} /></span>}
        actions={<><Button onClick={() => nav(`/sites/${s.id}/edit`)}>Edit site & geofence</Button><Button variant={active ? 'danger' : 'primary'} loading={setStatus.isPending} onClick={toggle}>{active ? 'Deactivate' : 'Reactivate'}</Button></>} />
      <Tabs label="Site sections" value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'workforce', label: 'Workforce', count: s.assignedWorkerCount }, { id: 'attendance', label: 'Attendance & hours' }, { id: 'reports', label: 'Shift reports' }, { id: 'incidents', label: 'Incidents' }, { id: 'history', label: 'Activity history' }]} />

      {tab === 'overview' && (
        <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
          <Card title="Location and geofence"><MapView height={380} sites={[{ id: s.id, name: s.name, geofence: s.geofence, active, selected: true }]} /></Card>
          <div className="space-y-4">
            <Card title="Site information"><KeyValue items={[
              { label: 'Site code', value: <span className="num">{s.code}</span> }, { label: 'Created by', value: s.createdByName }, { label: 'Created', value: formatDateTime(s.createdAt) }, { label: 'Last updated', value: formatDateTime(s.updatedAt) },
              { label: 'Description', value: s.description || '—' }, { label: 'Assigned workers', value: <span className="num">{s.assignedWorkerCount}</span> },
            ]} /></Card>
            <Card title="Geofence and shift rules"><KeyValue items={[
              { label: 'Latitude', value: <span className="num">{s.geofence.lat.toFixed(6)}</span> }, { label: 'Longitude', value: <span className="num">{s.geofence.lng.toFixed(6)}</span> }, { label: 'Radius', value: <span className="num">{s.geofence.radiusMeters} m</span> },
              { label: 'Shift length', value: `${s.shift.shiftLengthHours} h` }, { label: 'First shift starts', value: <span className="num">{s.shift.firstShiftStart}</span> }, { label: 'Regular hours / shift', value: `${s.shift.regularHoursPerShift} h` },
              { label: 'Report grace', value: `${s.shift.reportGraceMinutes} min` }, { label: 'Late tolerance', value: `${s.shift.lateToleranceMinutes} min` },
            ]} /></Card>
            <Card title="Payload served to the mobile app" actions={<Badge tone="info">GET /sites</Badge>}>
              <pre className="num overflow-x-auto rounded bg-canvas p-3 text-xs">{JSON.stringify({ id: s.id, name: s.name, status: s.status, geofence: s.geofence, shift: { shiftLengthHours: s.shift.shiftLengthHours, firstShiftStart: s.shift.firstShiftStart } }, null, 2)}</pre>
              <p className="mt-2 text-xs text-ink-mute">The same structured geofence is what the Node.js API should return to the Flutter app. In mock mode this is the dashboard's stored data, not a live API response.</p>
            </Card>
          </div>
        </div>
      )}

      {tab === 'workforce' && (
        <Card title="Assigned workforce" actions={<Button size="sm" variant="primary" onClick={() => setAssignOpen(true)}>Manage assignments</Button>} pad={false}>
          <DataTable caption="Workers assigned to this site" rows={s.assignments.filter((a) => a.userId.startsWith('W-'))} rowKey={(a) => a.id} empty={{ title: 'No workers assigned', hint: 'Use Manage assignments to add workers.' }}
            columns={[
              { key: 'w', header: 'Worker', render: (a) => <Link to={`/workforce/${a.userId}`} className="font-medium hover:underline">{a.workerName}<span className="block text-xs font-normal text-ink-mute">{a.userId}</span></Link> },
              { key: 'g', header: 'Shift group', render: (a) => <Badge tone="brand">Group {a.shiftGroup}</Badge> },
              { key: 'd', header: 'Assigned', render: (a) => formatDateTime(a.assignedAt) },
            ]} />
        </Card>
      )}
      {tab === 'attendance' && <Card pad={false} title="Attendance history and working hours"><AttendanceTable filter={{ siteId: s.id }} showSite={false} caption={`Attendance at ${s.name}`} /></Card>}
      {tab === 'reports' && <><WindowsStrip siteId={s.id} /><Card pad={false} title="Chronological report archive" className="mt-4"><ReportsTable filter={{ siteId: s.id }} showSite={false} caption={`Shift reports for ${s.name}`} /></Card></>}
      {tab === 'incidents' && <IncidentsTab siteId={s.id} />}
      {tab === 'history' && <HistoryTab siteId={s.id} />}

      <AssignModal open={assignOpen} onClose={() => setAssignOpen(false)} siteId={s.id} groups={Array.from({ length: shiftsPerDay(s.shift) }, (_, i) => String.fromCharCode(65 + i))} current={s.assignments.filter((a) => a.userId.startsWith('W-')).map((a) => ({ userId: a.userId, shiftGroup: a.shiftGroup }))} />
    </>
  );
}

function AssignModal({ open, onClose, siteId, groups, current }: { open: boolean; onClose: () => void; siteId: string; groups: string[]; current: Pick[] }) {
  const workers = useAllWorkers();
  const [picks, setPicks] = useState<Pick[] | null>(null);
  const value = picks ?? current;
  const save = useAction(sitesApi.setAssignments, { success: 'Assignments saved.', invalidate: ['sites', 'workers', 'audit'], onSuccess: () => { setPicks(null); onClose(); } });
  return (
    <Modal open={open} onClose={() => { setPicks(null); onClose(); }} title="Manage site assignments" description="Tick workers to assign and choose their shift group. Unticked workers are removed from this site." width="max-w-2xl"
      footer={<><Button onClick={() => { setPicks(null); onClose(); }}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={() => save.mutate(siteId, value)}>Save assignments</Button></>}>
      {workers.isLoading ? <Spinner /> : <WorkerPicker workers={workers.data ?? []} value={value} onChange={setPicks} groups={groups} currentSiteId={siteId} />}
    </Modal>
  );
}

function WindowsStrip({ siteId }: { siteId: string }) {
  const q = useQuery({ queryKey: ['reports', 'windows', siteId], queryFn: () => reportsApi.windows({ siteId }) });
  const top = (q.data ?? []).slice(0, 6);
  return (
    <Card title="Recent reporting windows">
      {q.isLoading ? <Spinner /> : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{top.map((w) => (
          <li key={w.id} className="flex items-center justify-between rounded-md border px-3 py-2"><span className="num text-xs">{w.shiftIdentifier}</span><StatusBadge value={w.state} /></li>
        ))}</ul>
      )}
    </Card>
  );
}

function IncidentsTab({ siteId }: { siteId: string }) {
  const rep = useQuery({ queryKey: ['reports', 'incidents', siteId], queryFn: () => reportsApi.list({ siteId, incidentsOnly: true, pageSize: 50 }) });
  const ev = useQuery({ queryKey: ['events', 'site', siteId], queryFn: () => eventsApi.list({ siteId, pageSize: 50 }) });
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="Reports with incidents or HSE events" pad={false}>
        <DataTable caption="Incident reports" rows={rep.data?.items} loading={rep.isLoading} error={rep.error} rowKey={(r) => r.id} empty={{ title: 'No incidents reported', hint: 'Shift reports with incidents or HSE events appear here.' }}
          columns={[
            { key: 'id', header: 'Shift', render: (r) => <Link className="num text-brand hover:underline" to={`/shift-reports/${r.id}`}>{r.shiftIdentifier}</Link> },
            { key: 'i', header: 'Details', render: (r) => <ul className="list-disc pl-4 text-xs">{[...r.incidents, ...r.hseEvents].map((x) => <li key={x}>{x}</li>)}</ul> },
          ]} />
      </Card>
      <Card title="Flagged events at this site" pad={false}>
        <DataTable caption="Flagged events" rows={ev.data?.items} loading={ev.isLoading} error={ev.error} rowKey={(r) => r.id} empty={{ title: 'No flagged events' }}
          columns={[
            { key: 't', header: 'Type', render: (r) => <Link to={`/flagged-events?event=${r.id}`} className="text-brand hover:underline">{humanize(r.type)}</Link> },
            { key: 'w', header: 'Occurred', render: (r) => <span className="num text-xs">{formatDateTime(r.occurredAt)}</span> },
            { key: 's', header: 'Status', render: (r) => <StatusBadge value={r.reviewStatus} /> },
          ]} />
      </Card>
    </div>
  );
}

function HistoryTab({ siteId }: { siteId: string }) {
  const q = useQuery({ queryKey: ['audit', 'site', siteId], queryFn: () => sitesApi.history(siteId) });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <Card title="Site modification history" pad={false}>
      {(q.data ?? []).length === 0 ? <p className="p-4 text-sm text-ink-soft">No recorded changes.</p> : (
        <ul className="divide-y">{q.data!.map((l) => (
          <li key={l.id} className="px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium">{humanize(l.action)}</span><span className="num text-xs text-ink-mute">{formatDateTime(l.timestamp)} · {l.actorName} · {l.id}</span></div>
            <p className="mt-0.5 text-sm text-ink-soft">{l.description}</p>
            {(l.previousValue != null || l.newValue != null) && <details className="mt-2"><summary className="cursor-pointer text-xs text-brand">Previous and new values</summary><div className="mt-2 overflow-x-auto rounded bg-canvas p-2"><DiffView previous={l.previousValue} next={l.newValue} /></div></details>}
          </li>
        ))}</ul>
      )}
      <div className="border-t p-3"><Banner tone="info">Audit entries are append-only and cannot be edited or deleted from the dashboard.</Banner></div>
    </Card>
  );
}
