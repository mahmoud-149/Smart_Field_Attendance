import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { vehiclesApi } from '@/api';
import { Card, KeyValue, PageHeader, Tabs } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { Badge, StatusBadge, humanize } from '@/components/ui/Badge';
import { SelectField } from '@/components/ui/Fields';
import { ErrorState, Spinner, useConfirm } from '@/components/ui/Feedback';
import { MapView } from '@/components/maps/MapView';
import { InspectionCard } from '@/components/domain/InspectionCard';
import { SessionDetailModal } from '@/components/domain/SessionDetailModal';
import { VehicleFormModal } from '@/components/domain/VehicleFormModal';
import { useAction } from '@/hooks/useMutationToast';
import { formatDateTime, formatDuration } from '@/utils/time';
import type { VehicleSessionRow } from '@/types/api';
import type { VehicleStatus } from '@/types/models';

type Tab = 'overview' | 'trips' | 'drivers' | 'inspections' | 'damage' | 'maintenance';

export default function VehicleDetailPage() {
  const { id = '' } = useParams();
  const confirm = useConfirm();
  const [tab, setTab] = useState<Tab>('overview');
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState<VehicleSessionRow | null>(null);
  const [next, setNext] = useState('');
  const q = useQuery({ queryKey: ['vehicles', 'detail', id], queryFn: () => vehiclesApi.get(id) });
  const setStatus = useAction(vehiclesApi.setStatus, { success: (v) => `${v.plateNumber} is now ${humanize(v.status).toLowerCase()}.`, invalidate: ['vehicles', 'audit'], onSuccess: () => setNext('') });
  const setActive = useAction(vehiclesApi.setActive, { success: (v) => `${v.plateNumber} ${v.isActive ? 'reactivated' : 'deactivated'}.`, invalidate: ['vehicles', 'audit'] });
  if (q.isLoading) return <Spinner label="Loading vehicle" />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const v = q.data;
  const toggle = async () => {
    if (await confirm({ title: v.isActive ? `Deactivate ${v.plateNumber}?` : `Reactivate ${v.plateNumber}?`, danger: v.isActive, confirmLabel: v.isActive ? 'Deactivate' : 'Reactivate', message: v.isActive ? 'The vehicle is set to Out of Service and cannot be claimed. History is kept.' : 'The vehicle stays Out of Service until you set it to Available.' })) setActive.mutate(v.id, !v.isActive);
  };
  const damaged = v.inspections.filter((i) => i.damageChecklist.some((d) => d.damaged) || (i.type === 'PRE_TRIP' && i.existingDamage));
  const active = v.sessions.find((s) => s.status === 'ACTIVE');
  const choices: VehicleStatus[] = ['AVAILABLE', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE'];
  return (
    <>
      <PageHeader title={`${v.plateNumber} · ${v.make} ${v.model}`} back={{ to: '/fleet', label: 'All vehicles' }}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="num">{v.id}</span><StatusBadge value={v.status} />{!v.isActive && <Badge>Inactive</Badge>}{v.maintenanceStatus !== 'NONE' && <StatusBadge value={v.maintenanceStatus} />}</span>}
        actions={<><Button onClick={() => setEdit(true)}>Edit</Button><Button variant={v.isActive ? 'danger' : 'primary'} loading={setActive.isPending} onClick={toggle}>{v.isActive ? 'Deactivate' : 'Reactivate'}</Button></>} />
      <Tabs label="Vehicle sections" value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'trips', label: 'Sessions & trips', count: v.sessions.length }, { id: 'drivers', label: 'Driver history' }, { id: 'inspections', label: 'Inspections', count: v.inspections.length }, { id: 'damage', label: 'Damage history', count: damaged.length }, { id: 'maintenance', label: 'Maintenance', count: v.alerts.length }]} />

      {tab === 'overview' && (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card title="Vehicle information"><KeyValue items={[
            { label: 'Plate', value: <span className="num">{v.plateNumber}</span> }, { label: 'Type', value: v.vehicleType }, { label: 'Make / model', value: `${v.make} ${v.model}` }, { label: 'Year', value: v.year },
            { label: 'Odometer', value: <span className="num">{v.odometerKm.toLocaleString()} km</span> }, { label: 'Fuel level', value: humanize(v.fuelLevel) }, { label: 'Current site', value: v.currentSiteName ?? '—' },
            { label: 'Assigned driver', value: v.assignedDriverName ?? '—' }, { label: 'Last inspection', value: formatDateTime(v.lastInspectionAt) }, { label: 'Open alerts', value: <span className="num">{v.openAlerts}</span> },
          ]} />
            <div className="mt-5 flex flex-wrap items-end gap-2 border-t pt-4">
              <SelectField label="Update status" className="min-w-[14rem]" value={next} onChange={(e) => setNext(e.target.value)} placeholder="Choose a status…" disabled={!!active} options={choices.filter((c) => c !== v.status).map((c) => ({ value: c, label: humanize(c) }))} hint={active ? `In use: end session ${active.id} first.` : 'In Use is set only by starting a session.'} />
              <Button variant="primary" disabled={!next} loading={setStatus.isPending} onClick={() => setStatus.mutate(v.id, next as VehicleStatus)}>Apply</Button>
            </div>
          </Card>
          <Card title="Current location">
            {v.lastKnownLocation ? <><MapView height={300} vehicles={[{ id: v.id, label: v.plateNumber, position: v.lastKnownLocation, status: v.status, simulated: true }]} /><p className="mt-2 text-xs text-ink-mute">Last known {v.lastKnownLocation.lat.toFixed(5)}, {v.lastKnownLocation.lng.toFixed(5)} at {formatDateTime(v.lastKnownLocation.at)}. Demo coordinates, not live tracking.</p></> : <p className="text-sm text-ink-soft">No location has been reported for this vehicle.</p>}
          </Card>
        </div>
      )}
      {tab === 'trips' && (
        <Card title="Vehicle session and trip history" pad={false}>
          <DataTable caption="Sessions" rows={v.sessions} rowKey={(s) => s.id} onRowClick={setOpen} empty={{ title: 'No sessions yet' }}
            columns={[
              { key: 'id', header: 'Session', render: (s) => <span className="num font-medium">{s.id}</span> }, { key: 'd', header: 'Driver', render: (s) => s.driverName },
              { key: 'a', header: 'Start', render: (s) => <span className="num text-xs">{formatDateTime(s.startedAt)}</span> }, { key: 'e', header: 'End', render: (s) => <span className="num text-xs">{s.endedAt ? formatDateTime(s.endedAt) : '—'}</span> },
              { key: 'k', header: 'Distance', className: 'text-right', render: (s) => <span className="num">{s.distanceKm != null ? `${s.distanceKm} km` : '—'}</span> }, { key: 'du', header: 'Duration', hideBelow: 'md', render: (s) => (s.durationMs != null ? formatDuration(s.durationMs) : '—') },
              { key: 'st', header: 'Status', render: (s) => <StatusBadge value={s.status} /> },
            ]} />
        </Card>
      )}
      {tab === 'drivers' && (
        <Card title="Driver history" pad={false}>
          <DataTable caption="Drivers" rows={v.driverHistory} rowKey={(d) => d.driverId} empty={{ title: 'No drivers yet' }}
            columns={[{ key: 'n', header: 'Driver', render: (d) => <Link className="font-medium hover:underline" to={`/workforce/${d.driverId}`}>{d.driverName}</Link> }, { key: 's', header: 'Sessions', className: 'text-right', render: (d) => <span className="num">{d.sessions}</span> }, { key: 'l', header: 'Last used', render: (d) => <span className="num text-xs">{formatDateTime(d.lastUsedAt)}</span> }]} />
        </Card>
      )}
      {tab === 'inspections' && <div className="space-y-3">{v.inspections.length === 0 ? <Card><p className="text-sm text-ink-soft">No inspections recorded.</p></Card> : v.inspections.map((i) => <InspectionCard key={i.id} i={i} />)}</div>}
      {tab === 'damage' && <div className="space-y-3">{damaged.length === 0 ? <Card><p className="text-sm text-ink-soft">No damage has been reported for this vehicle.</p></Card> : damaged.map((i) => <InspectionCard key={i.id} i={i} />)}</div>}
      {tab === 'maintenance' && (
        <Card title="Maintenance alerts" pad={false}>
          <DataTable caption="Maintenance alerts" rows={v.alerts} rowKey={(a) => a.id} empty={{ title: 'No maintenance alerts' }}
            columns={[{ key: 'i', header: 'Alert', render: (a) => <span className="num font-medium">{a.id}</span> }, { key: 'c', header: 'Category', render: (a) => humanize(a.category) }, { key: 'd', header: 'Description', hideBelow: 'md', render: (a) => a.description }, { key: 'p', header: 'Priority', render: (a) => <StatusBadge value={a.priority} /> }, { key: 's', header: 'Status', render: (a) => <StatusBadge value={a.status} /> }]} />
        </Card>
      )}
      <VehicleFormModal open={edit} onClose={() => setEdit(false)} vehicle={v} />
      <SessionDetailModal session={open} onClose={() => setOpen(null)} />
    </>
  );
}
