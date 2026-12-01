import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { vehiclesApi } from '@/api';
import { Card, PageHeader, Toolbar } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput } from '@/components/ui/Fields';
import { Badge, StatusBadge, humanize } from '@/components/ui/Badge';
import { VehicleFormModal } from '@/components/domain/VehicleFormModal';
import { useAllSites, useDebounced, usePageSize } from '@/hooks/useData';
import { formatDateTime } from '@/utils/time';

export default function FleetPage() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const status = sp.get('status') ?? '';
  const siteId = sp.get('site') ?? '';
  const setF = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); setPage(1); };
  const pageSize = usePageSize();
  const sites = useAllSites();
  const s = useDebounced(search);
  const q = useQuery({ queryKey: ['vehicles', 'list', s, status, siteId, page, pageSize], queryFn: () => vehiclesApi.list({ search: s, status: (status || undefined) as never, siteId: siteId || undefined, page, pageSize }), placeholderData: (p) => p });
  const fuel = { EMPTY: 'Empty', QUARTER: '¼', HALF: '½', THREE_QUARTERS: '¾', FULL: 'Full' } as const;
  return (
    <>
      <PageHeader title="Fleet Management" subtitle="Vehicles, custody status and maintenance state." actions={<Button variant="primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden />Add vehicle</Button>} />
      <Card pad={false}>
        <Toolbar>
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search plate, make, driver…" />
          <FilterSelect label="Filter by status" allLabel="All statuses" value={status} onChange={(v) => setF('status', v)} options={['AVAILABLE', 'IN_USE', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE'].map((x) => ({ value: x, label: humanize(x) }))} />
          <FilterSelect label="Filter by site" allLabel="All sites" value={siteId} onChange={(v) => setF('site', v)} options={(sites.data ?? []).map((x) => ({ value: x.id, label: x.name }))} />
        </Toolbar>
        <DataTable caption="Vehicles" rows={q.data?.items} rowKey={(r) => r.id} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()} onRowClick={(r) => nav(`/fleet/${r.id}`)}
          page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage} empty={{ title: 'No vehicles match', hint: 'Adjust the filters or add a vehicle.' }}
          columns={[
            { key: 'id', header: 'Vehicle ID', render: (r) => <span className="num font-medium">{r.id}</span> },
            { key: 'pl', header: 'Plate', render: (r) => <span className="num font-medium">{r.plateNumber}{!r.isActive && <Badge>Inactive</Badge>}</span> },
            { key: 'ty', header: 'Type', hideBelow: 'md', render: (r) => r.vehicleType }, { key: 'mm', header: 'Make & Model', hideBelow: 'md', render: (r) => `${r.make} ${r.model} (${r.year})` },
            { key: 'dr', header: 'Assigned Driver', hideBelow: 'md', render: (r) => r.assignedDriverName ?? <span className="text-ink-mute">—</span> }, { key: 'st', header: 'Status', render: (r) => <StatusBadge value={r.status} /> },
            { key: 'si', header: 'Current Site', hideBelow: 'lg', render: (r) => r.currentSiteName ?? '—' },
            { key: 'll', header: 'Last Known Location', hideBelow: 'lg', render: (r) => (r.lastKnownLocation ? <span className="num text-xs">{r.lastKnownLocation.lat.toFixed(4)}, {r.lastKnownLocation.lng.toFixed(4)}<span className="block text-ink-mute">{formatDateTime(r.lastKnownLocation.at)}</span></span> : '—') },
            { key: 'od', header: 'Odometer', className: 'text-right', hideBelow: 'md', render: (r) => <span className="num">{r.odometerKm.toLocaleString()} km</span> }, { key: 'fu', header: 'Fuel', hideBelow: 'lg', render: (r) => fuel[r.fuelLevel] },
            { key: 'li', header: 'Last Inspection', hideBelow: 'lg', render: (r) => formatDateTime(r.lastInspectionAt) },
            { key: 'ms', header: 'Maintenance', render: (r) => (r.maintenanceStatus === 'NONE' ? <span className="text-xs text-ink-mute">No open alerts</span> : <span className="flex items-center gap-1.5"><StatusBadge value={r.maintenanceStatus} /><span className="num text-xs text-ink-mute">{r.openAlerts}</span></span>) },
          ]} />
      </Card>
      <VehicleFormModal open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
