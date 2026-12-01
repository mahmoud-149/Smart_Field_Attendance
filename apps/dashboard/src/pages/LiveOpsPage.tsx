import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { dashboardApi } from '@/api';
import { Card, PageHeader, StatCard } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect } from '@/components/ui/Fields';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Banner, ErrorState, Spinner } from '@/components/ui/Feedback';
import { MapView } from '@/components/maps/MapView';
import { useAllSites, usePrefs } from '@/hooks/useData';
import { useAction } from '@/hooks/useMutationToast';
import { isMockMode } from '@/config';
import { formatDateTime, formatTime, relativeTime } from '@/utils/time';

export default function LiveOpsPage() {
  const qc = useQueryClient();
  const sites = useAllSites();
  const prefs = usePrefs();
  const [siteId, setSiteId] = useState('');
  const [vehFilter, setVehFilter] = useState('');
  const simOn = isMockMode() && !!prefs.data?.simulation.enabled;
  const interval = (prefs.data?.simulation.intervalSec ?? 6) * 1000;
  const q = useQuery({ queryKey: ['live', siteId], queryFn: () => dashboardApi.live(siteId || undefined), refetchInterval: interval });

  useEffect(() => {
    if (!simOn) return;
    const t = setInterval(async () => { await dashboardApi.simulationTick(); qc.invalidateQueries({ queryKey: ['live'] }); }, interval);
    return () => clearInterval(t);
  }, [simOn, interval, qc]);

  const checkIn = useAction(dashboardApi.simulateCheckIn, { success: 'Demo check-in added (simulated, not a device event).', invalidate: ['live', 'attendance', 'audit'] });
  const checkOut = useAction(dashboardApi.simulateCheckOut, { success: 'Demo check-out added (simulated).', invalidate: ['live', 'attendance', 'audit'] });

  const d = q.data;
  const vehicles = useMemo(() => (d?.vehicles ?? []).filter((v) => !vehFilter || v.vehicle.status === vehFilter), [d, vehFilter]);
  if (q.isLoading) return <Spinner label="Loading live operations" />;
  if (q.error || !d) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const totalPresent = d.sites.reduce((s, x) => s + x.present.length, 0);

  return (
    <>
      <PageHeader title="Live Operations" subtitle={`Auto-refreshing every ${interval / 1000}s. Last update ${relativeTime(d.generatedAt)}.`}
        actions={<><FilterSelect label="Select site" allLabel="All active sites" value={siteId} onChange={setSiteId} options={(sites.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => ({ value: s.id, label: s.name }))} /><Button size="sm" onClick={() => q.refetch()} loading={q.isFetching}>Refresh</Button></>} />
      {isMockMode() && <div className="mb-4"><Banner tone="warn" title={simOn ? 'DEMO / SIMULATED' : 'Demo data'}>{simOn ? 'Vehicle positions on this page are moved by a simulation timer. They are not real GPS tracking.' : 'Simulation is off. Positions shown are the last stored demo coordinates.'} Attendance rows come from the local demo database. Control this in Settings.</Banner></div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Active sites" value={d.sites.length} /><StatCard label="Workers on site now" value={totalPresent} tone="ok" />
        <StatCard label="Vehicles in use" value={d.vehicles.filter((v) => v.session).length} /><StatCard label="Incomplete records" value={d.sites.reduce((s, x) => s + x.incomplete.length, 0)} tone="warn" />
      </div>

      <Card title="Map" className="mt-5" actions={isMockMode() && <Badge tone="ochre">Vehicle positions: DEMO / SIMULATED</Badge>}>
        <MapView height={400} sites={d.sites.map((s) => ({ id: s.site.id, name: s.site.name, geofence: s.site.geofence, active: true }))}
          vehicles={d.vehicles.filter((v) => v.position).map((v) => ({ id: v.vehicle.id, label: v.vehicle.plateNumber, position: v.position!, status: v.vehicle.status, simulated: isMockMode(), trail: v.trail.map((t) => ({ lat: t.lat, lng: t.lng })) }))} />
      </Card>

      <div className="mt-5 space-y-5">
        {d.sites.length === 0 && <Card><p className="text-sm text-ink-soft">No active site matches. Activate a site in Sites & Geofences.</p></Card>}
        {d.sites.map((s) => (
          <Card key={s.site.id} pad={false} title={<span className="flex flex-wrap items-center gap-2"><Link to={`/sites/${s.site.id}`} className="hover:underline">{s.site.name}</Link>{s.currentWindow && <Badge tone="info">{s.currentWindow.shiftIdentifier}</Badge>}</span>}
            actions={<span className="flex flex-wrap items-center gap-3 text-xs text-ink-soft"><span className="num">{s.present.length} present</span><span className="num">{s.checkedInCount} checked in</span><span className="num">{s.checkedOutCount} checked out</span><span className="num">last sync {s.lastSyncAt ? formatTime(s.lastSyncAt) : '—'}</span>
              {isMockMode() && <Button size="sm" variant="ochre" loading={checkIn.isPending} onClick={() => checkIn.mutate(s.site.id)} title="Demo only">Simulate check-in</Button>}</span>}>
            <DataTable caption={`Workers present at ${s.site.name}`} rows={s.present} rowKey={(r) => r.id} empty={{ title: 'Nobody is checked in', hint: 'Verified check-ins without a check-out appear here.' }}
              columns={[
                { key: 'w', header: 'Worker', render: (r) => <Link to={`/workforce/${r.userId}`} className="font-medium hover:underline">{r.workerName}</Link> }, { key: 'in', header: 'Checked in', render: (r) => <span className="num">{formatDateTime(r.checkInAt)}</span> },
                { key: 'sy', header: 'Last synchronized', render: (r) => <span className="num text-xs">{formatDateTime(r.syncedAt)}</span> }, { key: 'o', header: 'Origin', render: (r) => (r.origin === 'DASHBOARD_DEMO' ? <Badge tone="ochre">Simulated</Badge> : <Badge>Seed</Badge>) },
                { key: 'a', header: 'Actions', render: (r) => (isMockMode() ? <Button size="sm" loading={checkOut.isPending} onClick={() => checkOut.mutate(r.id)}>Simulate check-out</Button> : null) },
              ]} />
            {s.checkedOut.length > 0 && <details className="border-t px-4 py-3"><summary className="cursor-pointer text-xs font-semibold text-ink-soft">Workers who checked out this shift ({s.checkedOut.length})</summary>
              <ul className="mt-2 flex flex-wrap gap-2">{s.checkedOut.map((r) => <li key={r.id} className="rounded-md border px-2 py-1 text-xs"><Link to={`/workforce/${r.userId}`} className="font-medium hover:underline">{r.workerName}</Link> · out {formatTime(r.checkOutAt)}</li>)}</ul></details>}
            {s.incomplete.length > 0 && <div className="border-t p-3"><div className="mb-2 text-xs font-semibold text-warn">Incomplete attendance records ({s.incomplete.length})</div>
              <ul className="flex flex-wrap gap-2">{s.incomplete.map((r) => <li key={r.id} className="rounded-md bg-warn-soft px-2 py-1 text-xs text-warn">{r.workerName}: in {formatDateTime(r.checkInAt)}, no check-out</li>)}</ul></div>}
          </Card>
        ))}
      </div>

      <Card title="Vehicles" pad={false} className="mt-5" actions={<FilterSelect label="Filter vehicles by status" allLabel="All statuses" value={vehFilter} onChange={setVehFilter} options={['AVAILABLE', 'IN_USE', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE'].map((x) => ({ value: x, label: x.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) }))} />}>
        <DataTable caption="Vehicle status" rows={vehicles} rowKey={(v) => v.vehicle.id} empty={{ title: 'No vehicles match' }}
          columns={[
            { key: 'p', header: 'Vehicle', render: (v) => <Link to={`/fleet/${v.vehicle.id}`} className="num font-medium hover:underline">{v.vehicle.plateNumber}</Link> }, { key: 's', header: 'Status', render: (v) => <StatusBadge value={v.vehicle.status} /> },
            { key: 'd', header: 'Driver / session', render: (v) => (v.session ? <span>{v.session.driverName}<span className="num block text-xs text-ink-mute">{v.session.id} since {formatTime(v.session.startedAt)}</span></span> : '—') },
            { key: 'l', header: 'Last reported location', render: (v) => (v.position ? <span className="num text-xs">{v.position.lat.toFixed(5)}, {v.position.lng.toFixed(5)}<span className="block text-ink-mute">{formatDateTime(v.position.at)}{isMockMode() ? ' · DEMO' : ''}</span></span> : '—') },
          ]} />
      </Card>
    </>
  );
}
