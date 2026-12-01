import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { maintenanceApi } from '@/api';
import { Card, KeyValue, PageHeader, Toolbar } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput, SelectField, TextArea } from '@/components/ui/Fields';
import { Banner, useToast } from '@/components/ui/Feedback';
import { StatusBadge, humanize } from '@/components/ui/Badge';
import { useAllVehicles, useDebounced, usePageSize } from '@/hooks/useData';
import { fieldErrors, useAction } from '@/hooks/useMutationToast';
import { formatDateTime } from '@/utils/time';
import type { MaintenanceRow } from '@/types/api';
import type { MaintenanceCategory, MaintenanceStatus, Priority } from '@/types/models';

const CATS: MaintenanceCategory[] = ['ENGINE_PROBLEM', 'TIRE_DAMAGE', 'BRAKE_PROBLEM', 'WARNING_LIGHT', 'MECHANICAL_ISSUE', 'OTHER'];
const STATUSES: MaintenanceStatus[] = ['OPEN', 'UNDER_REVIEW', 'IN_PROGRESS', 'RESOLVED'];
const PRIOS: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export default function MaintenancePage() {
  const [f, setF] = useState({ status: '', priority: '', category: '', vehicleId: '' });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<MaintenanceRow | null>(null);
  const [creating, setCreating] = useState(false);
  const vehicles = useAllVehicles();
  const pageSize = usePageSize();
  const s = useDebounced(search);
  const set = (k: keyof typeof f, v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };
  const q = useQuery({ queryKey: ['maintenance', 'list', f, s, page, pageSize], queryFn: () => maintenanceApi.list({ status: (f.status || undefined) as never, priority: (f.priority || undefined) as never, category: (f.category || undefined) as never, vehicleId: f.vehicleId || undefined, search: s, page, pageSize }), placeholderData: (p) => p });
  return (
    <>
      <PageHeader title="Maintenance" subtitle="Alerts raised from post-trip inspections or entered manually. Update the status and record the resolution." actions={<Button variant="primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" aria-hidden />Raise alert</Button>} />
      <Card pad={false}>
        <Toolbar>
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search alert, plate, description…" />
          <FilterSelect label="Filter by status" allLabel="Any status" value={f.status} onChange={(v) => set('status', v)} options={STATUSES.map((x) => ({ value: x, label: humanize(x) }))} />
          <FilterSelect label="Filter by priority" allLabel="Any priority" value={f.priority} onChange={(v) => set('priority', v)} options={PRIOS.map((x) => ({ value: x, label: humanize(x) }))} />
          <FilterSelect label="Filter by category" allLabel="Any category" value={f.category} onChange={(v) => set('category', v)} options={CATS.map((x) => ({ value: x, label: humanize(x) }))} />
          <FilterSelect label="Filter by vehicle" allLabel="All vehicles" value={f.vehicleId} onChange={(v) => set('vehicleId', v)} options={(vehicles.data ?? []).map((x) => ({ value: x.id, label: x.plateNumber }))} />
        </Toolbar>
        <DataTable caption="Maintenance alerts" rows={q.data?.items} rowKey={(r) => r.id} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()} onRowClick={setOpen} page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage} empty={{ title: 'No maintenance alerts', hint: 'Alerts appear when a driver reports a problem in a post-trip inspection.' }}
          columns={[
            { key: 'id', header: 'Alert ID', render: (r) => <span className="num font-medium">{r.id}</span> }, { key: 'v', header: 'Vehicle', render: (r) => <Link to={`/fleet/${r.vehicleId}`} onClick={(e) => e.stopPropagation()} className="num hover:underline">{r.plateNumber}</Link> },
            { key: 'rb', header: 'Reported By', hideBelow: 'lg', render: (r) => r.reportedByName }, { key: 'c', header: 'Issue Type', render: (r) => humanize(r.category) }, { key: 'd', header: 'Description', hideBelow: 'md', render: (r) => <span className="line-clamp-2 max-w-md">{r.description}</span> },
            { key: 'dt', header: 'Reported', hideBelow: 'lg', render: (r) => <span className="num text-xs">{formatDateTime(r.reportedAt)}</span> }, { key: 'p', header: 'Priority', render: (r) => <StatusBadge value={r.priority} /> }, { key: 's', header: 'Status', render: (r) => <StatusBadge value={r.status} /> },
            { key: 'in', header: 'Inspection', hideBelow: 'lg', render: (r) => <span className="num text-xs">{r.inspectionId ?? '—'}</span> }, { key: 'res', header: 'Resolution', hideBelow: 'lg', render: (r) => <span className="line-clamp-1 max-w-xs text-xs text-ink-soft">{r.resolutionDetails ?? '—'}</span> },
          ]} />
      </Card>
      <AlertModal alert={open} onClose={() => setOpen(null)} />
      <CreateModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function AlertModal({ alert, onClose }: { alert: MaintenanceRow | null; onClose: () => void }) {
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [res, setRes] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const save = useAction(maintenanceApi.setStatus, {
    success: (r) => `Alert ${r.alert.id} is now ${humanize(r.alert.status).toLowerCase()}.${r.vehicleStatusChange ? ` ${r.alert.plateNumber} moved to ${humanize(r.vehicleStatusChange.to).toLowerCase()}.` : ''}`,
    invalidate: ['maintenance', 'vehicles', 'audit'], silentError: true,
    onSuccess: (r) => { if (r.note) toast.info(r.note); setStatus(''); setRes(''); setErr({}); onClose(); },
  });
  const a = alert;
  const idx = a ? STATUSES.indexOf(a.status) : 0;
  const submit = async () => { setErr({}); try { await save.mutateAsync(a!.id, { status: status as MaintenanceStatus, resolutionDetails: res }); } catch (e) { setErr({ ...fieldErrors(e), _: e instanceof Error ? e.message : 'Failed.' }); } };
  return (
    <Modal open={!!a} onClose={() => { setStatus(''); setErr({}); onClose(); }} width="max-w-2xl" title={a ? `Alert ${a.id}` : ''} footer={<><Button onClick={onClose}>Close</Button>{a && a.status !== 'RESOLVED' && <Button variant="primary" loading={save.isPending} disabled={!status} onClick={submit}>Update status</Button>}</>}>
      {a && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><StatusBadge value={a.status} /><StatusBadge value={a.priority} /></div>
          <KeyValue items={[{ label: 'Vehicle', value: <Link className="hover:underline" to={`/fleet/${a.vehicleId}`}>{a.plateNumber}</Link> }, { label: 'Reported by', value: a.reportedByName }, { label: 'Category', value: humanize(a.category) }, { label: 'Reported', value: formatDateTime(a.reportedAt) }, { label: 'Associated inspection', value: a.inspectionId ?? '—' }, { label: 'Last updated', value: formatDateTime(a.updatedAt) }]} />
          <div><div className="text-xs text-ink-mute">Description</div><p className="mt-0.5 text-sm">{a.description}</p></div>
          {a.status === 'RESOLVED' ? <Banner tone="ok" title="Resolved">{a.resolutionDetails}</Banner> : (
            <div className="space-y-3 rounded-md border p-3">
              <SelectField label="Move to" placeholder="Choose the next status…" value={status} onChange={(e) => setStatus(e.target.value)} options={STATUSES.filter((_, i) => i > idx).map((x) => ({ value: x, label: humanize(x) }))} />
              {status === 'RESOLVED' && <TextArea label="Resolution details" required value={res} onChange={(e) => setRes(e.target.value)} error={err.resolutionDetails} />}
              {err._ && !err.resolutionDetails && <p role="alert" className="text-sm text-bad">{err._}</p>}
              <p className="text-xs text-ink-mute">In progress (or high-priority under review) moves an Available vehicle to Under Maintenance. Resolving returns it to Available when no other alert is open.</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function CreateModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const vehicles = useAllVehicles();
  const [v, setV] = useState({ vehicleId: '', category: '', priority: 'MEDIUM', description: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const save = useAction(maintenanceApi.create, { success: (a) => `Alert ${a.id} raised for ${a.plateNumber}.`, invalidate: ['maintenance', 'vehicles', 'events', 'audit'], silentError: true, onSuccess: () => { setV({ vehicleId: '', category: '', priority: 'MEDIUM', description: '' }); setErr({}); onClose(); } });
  const submit = async () => { setErr({}); try { await save.mutateAsync({ vehicleId: v.vehicleId, category: v.category as MaintenanceCategory, priority: v.priority as Priority, description: v.description }); } catch (e) { setErr({ ...fieldErrors(e), _: e instanceof Error ? e.message : 'Failed.' }); } };
  return (
    <Modal open={open} onClose={onClose} title="Raise maintenance alert" description="For faults reported outside a post-trip inspection." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={submit}>Raise alert</Button></>}>
      <div className="grid gap-4">
        <SelectField label="Vehicle" required placeholder="Choose…" value={v.vehicleId} onChange={(e) => setV({ ...v, vehicleId: e.target.value })} options={(vehicles.data ?? []).map((x) => ({ value: x.id, label: `${x.plateNumber} · ${x.make} ${x.model}` }))} error={err.vehicleId} />
        <SelectField label="Category" required placeholder="Choose…" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} options={CATS.map((x) => ({ value: x, label: humanize(x) }))} error={err.category} />
        <SelectField label="Priority" value={v.priority} onChange={(e) => setV({ ...v, priority: e.target.value })} options={PRIOS.map((x) => ({ value: x, label: humanize(x) }))} />
        <TextArea label="Description" required value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} error={err.description} />
        {err._ && !err.description && !err.vehicleId && !err.category && <p role="alert" className="text-sm text-bad">{err._}</p>}
      </div>
    </Modal>
  );
}
