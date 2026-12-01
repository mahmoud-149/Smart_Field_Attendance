import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { attendanceApi, eventsApi, reportsApi, workersApi } from '@/api';
import { Card, KeyValue, PageHeader, Tabs } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { DataTable } from '@/components/ui/DataTable';
import { Badge, StatusBadge, humanize } from '@/components/ui/Badge';
import { Banner, ErrorState, Spinner, useConfirm } from '@/components/ui/Feedback';
import { AttendanceTable, Mini } from '@/components/domain/AttendanceTable';
import { reportColumns } from '@/components/domain/ReportsTable';
import { WorkerFormModal } from '@/components/domain/WorkerFormModal';
import { useAllSites } from '@/hooks/useData';
import { useAction } from '@/hooks/useMutationToast';
import { formatDate, formatDateTime, formatHours, shiftsPerDay } from '@/utils/time';
import type { AssignmentInput } from '@/types/api';

type Tab = 'profile' | 'sites' | 'attendance' | 'hours' | 'reports' | 'events';

export default function WorkerDetailPage() {
  const { id = '' } = useParams();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>('profile');
  const [edit, setEdit] = useState(false);
  const [assign, setAssign] = useState(false);
  const q = useQuery({ queryKey: ['workers', 'detail', id], queryFn: () => workersApi.get(id) });
  const setStatus = useAction(workersApi.setStatus, { success: (w) => `${w.fullName} ${w.isActive ? 'activated' : 'deactivated'}.`, invalidate: ['workers', 'audit'] });
  if (q.isLoading) return <Spinner label="Loading worker" />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const w = q.data;
  const toggle = async () => {
    const ok = await confirm({ title: w.isActive ? `Deactivate ${w.fullName}?` : `Activate ${w.fullName}?`, danger: w.isActive, confirmLabel: w.isActive ? 'Deactivate' : 'Activate',
      message: w.isActive ? 'Deactivated workers are excluded from the active headcount and cannot be assigned. Their history is kept.' : 'The worker returns to the active headcount.' });
    if (ok) setStatus.mutate(w.id, !w.isActive);
  };
  return (
    <>
      <PageHeader title={w.fullName} back={{ to: '/workforce', label: 'All workers' }} subtitle={<span className="flex flex-wrap items-center gap-2"><span className="num">{w.id}</span><span>·</span><span>{w.jobTitle}</span><StatusBadge value={w.currentStatus} /></span>}
        actions={<><Button onClick={() => setEdit(true)}>Edit</Button><Button variant={w.isActive ? 'danger' : 'primary'} loading={setStatus.isPending} onClick={toggle}>{w.isActive ? 'Deactivate' : 'Activate'}</Button></>} />
      <Tabs label="Worker sections" value={tab} onChange={setTab} tabs={[{ id: 'profile', label: 'Profile' }, { id: 'sites', label: 'Assigned sites', count: w.assignedSiteIds.length }, { id: 'attendance', label: 'Attendance' }, { id: 'hours', label: 'Hours & overtime' }, { id: 'reports', label: 'Site shift reports' }, { id: 'events', label: 'Flagged events' }]} />

      {tab === 'profile' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Personal information"><KeyValue items={[{ label: 'Full name', value: w.fullName }, { label: 'Phone', value: <span className="num">{w.phone}</span> }, { label: 'Email', value: w.email }, { label: 'Registered', value: formatDate(w.registeredAt) }]} /></Card>
          <Card title="Employment information"><KeyValue items={[{ label: 'Employee number', value: <span className="num">{w.employeeNumber}</span> }, { label: 'Job title', value: w.jobTitle }, { label: 'Department', value: w.department }, { label: 'Account status', value: <StatusBadge value={w.isActive ? 'ACTIVE' : 'INACTIVE'} /> }, { label: 'Roles', value: w.roles.map((r) => humanize(r)).join(', ') }]} /></Card>
          <Card title="Face enrollment" className="lg:col-span-2">
            <div className="flex flex-wrap items-center gap-3"><StatusBadge value={w.enrollmentStatus} />
              <p className="text-sm text-ink-soft">Enrollment is completed by the worker in the mobile app. The dashboard stores and shows status only: no photographs or biometric templates are kept here, and no verification is performed by the dashboard.</p></div>
          </Card>
        </div>
      )}

      {tab === 'sites' && (
        <Card title="Site assignments" actions={<Button size="sm" variant="primary" onClick={() => setAssign(true)}>Edit assignments</Button>} pad={false}>
          <DataTable caption="Assigned sites" rows={w.assignments} rowKey={(a) => a.id} empty={{ title: 'Not assigned to any site', hint: 'Use Edit assignments to add one or more sites.' }}
            columns={[
              { key: 's', header: 'Site', render: (a) => <Link className="font-medium hover:underline" to={`/sites/${a.siteId}`}>{w.assignedSiteNames[w.assignedSiteIds.indexOf(a.siteId)]}<span className="block text-xs font-normal text-ink-mute">{a.siteId}</span></Link> },
              { key: 'g', header: 'Shift group', render: (a) => <Badge tone="brand">Group {a.shiftGroup}</Badge> }, { key: 'd', header: 'Assigned', render: (a) => formatDateTime(a.assignedAt) },
            ]} />
        </Card>
      )}
      {tab === 'attendance' && <Card pad={false} title="Attendance history"><AttendanceTable filter={{ workerId: w.id }} showWorker={false} caption={`Attendance for ${w.fullName}`} /></Card>}
      {tab === 'hours' && <HoursTab workerId={w.id} />}
      {tab === 'reports' && <WorkerReports siteIds={w.assignedSiteIds} />}
      {tab === 'events' && <WorkerEvents workerId={w.id} />}

      <WorkerFormModal open={edit} onClose={() => setEdit(false)} worker={w} />
      <AssignModal open={assign} onClose={() => setAssign(false)} workerId={w.id} current={w.assignments.map((a) => ({ siteId: a.siteId, shiftGroup: a.shiftGroup }))} />
    </>
  );
}

function HoursTab({ workerId }: { workerId: string }) {
  const q = useQuery({ queryKey: ['attendance', 'worker-summary', workerId], queryFn: () => attendanceApi.forWorker(workerId, { pageSize: 1 }) });
  const m = useQuery({ queryKey: ['attendance', 'worker-month', workerId], queryFn: () => attendanceApi.summary({ period: 'week', workerId }) });
  if (q.isLoading) return <Spinner />;
  const t = q.data?.totals;
  return (
    <div className="space-y-4">
      <Card><div className="grid grid-cols-2 gap-4 sm:grid-cols-4"><Mini label="Records" value={t?.records ?? 0} /><Mini label="Verified hours" value={formatHours(t?.hours ?? 0)} /><Mini label="Overtime" value={formatHours(t?.overtime ?? 0)} /><Mini label="Missing check-outs" value={t?.missingCheckouts ?? 0} warn={!!t?.missingCheckouts} /></div>
        <p className="mt-3 text-xs text-ink-mute">Hours count only when both check-in and check-out are verified. Records without a verified check-out are listed separately and add no hours.</p></Card>
      <Card title="Weekly breakdown" pad={false}>
        <DataTable caption="Weekly hours" rows={m.data} loading={m.isLoading} rowKey={(r) => r.period} empty={{ title: 'No hours yet' }}
          columns={[{ key: 'p', header: 'Week', render: (r) => r.period }, { key: 'r', header: 'Records', className: 'text-right', render: (r) => <span className="num">{r.records}</span> }, { key: 'h', header: 'Verified hours', className: 'text-right', render: (r) => <span className="num">{formatHours(r.hours)}</span> }, { key: 'o', header: 'Overtime', className: 'text-right', render: (r) => <span className="num">{formatHours(r.overtime)}</span> }, { key: 'm', header: 'Missing check-outs', className: 'text-right', render: (r) => <span className="num">{r.missingCheckouts}</span> }]} />
      </Card>
    </div>
  );
}

function WorkerReports({ siteIds }: { siteIds: string[] }) {
  const q = useQuery({ queryKey: ['reports', 'for-sites', siteIds], queryFn: async () => (await Promise.all(siteIds.map((s) => reportsApi.list({ siteId: s, pageSize: 10 })))).flatMap((r) => r.items).sort((a, b) => b.windowStart.localeCompare(a.windowStart)), enabled: siteIds.length > 0 });
  return <Card pad={false} title="Shift reports for the worker's sites"><DataTable caption="Site shift reports" rows={siteIds.length ? q.data : []} loading={q.isLoading} error={q.error} rowKey={(r) => r.id} columns={reportColumns(true)} empty={{ title: 'No reports', hint: 'The worker is not assigned to a site with reports yet.' }} /></Card>;
}

function WorkerEvents({ workerId }: { workerId: string }) {
  const q = useQuery({ queryKey: ['events', 'worker', workerId], queryFn: async () => (await eventsApi.list({ pageSize: 500 })).items.filter((e) => e.workerId === workerId) });
  return <Card pad={false} title="Flagged events"><DataTable caption="Flagged events for this worker" rows={q.data} loading={q.isLoading} error={q.error} rowKey={(e) => e.id} empty={{ title: 'No flagged events', hint: 'Nothing suspicious has been recorded for this worker.' }}
    columns={[{ key: 't', header: 'Type', render: (e) => <Link className="text-brand hover:underline" to={`/flagged-events?event=${e.id}`}>{humanize(e.type)}</Link> }, { key: 'd', header: 'Description', render: (e) => e.description }, { key: 'w', header: 'When', render: (e) => <span className="num text-xs">{formatDateTime(e.occurredAt)}</span> }, { key: 's', header: 'Status', render: (e) => <StatusBadge value={e.reviewStatus} /> }]} /></Card>;
}

function AssignModal({ open, onClose, workerId, current }: { open: boolean; onClose: () => void; workerId: string; current: AssignmentInput[] }) {
  const sites = useAllSites();
  const [draft, setDraft] = useState<AssignmentInput[] | null>(null);
  const value = draft ?? current;
  const save = useAction(workersApi.setAssignments, { success: 'Assignments saved.', invalidate: ['workers', 'sites', 'audit'], onSuccess: () => { setDraft(null); onClose(); } });
  const toggle = (siteId: string, groups: string[]) => setDraft(value.some((v) => v.siteId === siteId) ? value.filter((v) => v.siteId !== siteId) : [...value, { siteId, shiftGroup: groups[0] }]);
  const close = () => { setDraft(null); onClose(); };
  return (
    <Modal open={open} onClose={close} title="Edit site assignments" description="A worker can be assigned to several sites. Unticking a site removes the assignment." footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={() => save.mutate(workerId, value)}>Save assignments</Button></>}>
      {sites.isLoading ? <Spinner /> : (
        <ul className="divide-y rounded-md border">{(sites.data ?? []).map((s) => {
          const groups = Array.from({ length: shiftsPerDay(s.shift) }, (_, i) => String.fromCharCode(65 + i));
          const cur = value.find((v) => v.siteId === s.id);
          return (
            <li key={s.id} className="flex items-center gap-3 px-3 py-2.5">
              <input id={`as-${s.id}`} type="checkbox" checked={!!cur} onChange={() => toggle(s.id, groups)} className="h-4 w-4 accent-[rgb(var(--c-brand))]" />
              <label htmlFor={`as-${s.id}`} className="flex-1 cursor-pointer"><span className="block text-sm font-medium">{s.name}</span><span className="text-xs text-ink-mute">{s.locationLabel}{s.status === 'INACTIVE' ? ' · inactive' : ''}</span></label>
              {cur && <select aria-label={`Shift group at ${s.name}`} className="input w-24 py-1" value={cur.shiftGroup} onChange={(e) => setDraft(value.map((v) => (v.siteId === s.id ? { ...v, shiftGroup: e.target.value } : v)))}>{groups.map((g) => <option key={g} value={g}>Group {g}</option>)}</select>}
            </li>
          );
        })}</ul>
      )}
      <div className="mt-3"><Banner tone="info">Each added or removed assignment is recorded in the audit log.</Banner></div>
    </Modal>
  );
}
