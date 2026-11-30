import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { sitesApi } from '@/api';
import { Card, PageHeader, Toolbar } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput } from '@/components/ui/Fields';
import { StatusBadge } from '@/components/ui/Badge';
import { MapView } from '@/components/maps/MapView';
import { useDebounced, usePageSize } from '@/hooks/useData';
import { formatDate } from '@/utils/time';

export default function SitesPage() {
  const nav = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = usePageSize();
  const s = useDebounced(search);
  const q = useQuery({ queryKey: ['sites', 'list', s, status, page, pageSize], queryFn: () => sitesApi.list({ search: s, status: (status || undefined) as 'ACTIVE' | 'INACTIVE' | undefined, page, pageSize }), placeholderData: (p) => p });
  const all = useQuery({ queryKey: ['sites', 'all'], queryFn: () => sitesApi.listAll() });
  return (
    <>
      <PageHeader title="Sites & Geofences" subtitle="Create work sites, draw their geofences and control who is assigned. Coordinates and radius are served to the mobile app."
        actions={<Button variant="primary" onClick={() => nav('/sites/new')}><Plus className="h-4 w-4" aria-hidden />Add New Site</Button>} />
      <Card pad={false}>
        <Toolbar>
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name, ID, location…" />
          <FilterSelect label="Filter by status" allLabel="All statuses" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }]} />
        </Toolbar>
        <DataTable caption="Sites" rows={q.data?.items} rowKey={(r) => r.id} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()} onRowClick={(r) => nav(`/sites/${r.id}`)}
          page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage}
          empty={{ title: 'No sites found', hint: search || status ? 'Try clearing the filters.' : 'Add your first site to start tracking attendance.', action: <Button variant="primary" size="sm" onClick={() => nav('/sites/new')}>Add New Site</Button> }}
          columns={[
            { key: 'id', header: 'Site ID', render: (r) => <span className="num font-medium">{r.id}</span> },
            { key: 'name', header: 'Site Name', render: (r) => <span className="font-medium">{r.name}</span> },
            { key: 'loc', header: 'Location', hideBelow: 'md', render: (r) => r.locationLabel },
            { key: 'co', header: 'Coordinates', hideBelow: 'lg', render: (r) => <span className="num text-xs">{r.geofence.lat.toFixed(5)}, {r.geofence.lng.toFixed(5)}</span> },
            { key: 'rad', header: 'Geofence Radius', className: 'text-right', render: (r) => <span className="num">{r.geofence.radiusMeters} m</span> },
            { key: 'wk', header: 'Assigned Workers', className: 'text-right', render: (r) => <span className="num">{r.assignedWorkerCount}</span> },
            { key: 'sh', header: 'Shift Definition', hideBelow: 'lg', render: (r) => <span className="num text-xs">{r.shift.shiftLengthHours} h from {r.shift.firstShiftStart}<span className="block text-ink-mute">{r.shift.regularHoursPerShift} h regular</span></span> },
            { key: 'st', header: 'Status', render: (r) => <StatusBadge value={r.status} /> },
            { key: 'by', header: 'Created By', hideBelow: 'lg', render: (r) => r.createdByName },
            { key: 'dt', header: 'Created', hideBelow: 'lg', render: (r) => formatDate(r.createdAt) },
            { key: 'act', header: 'Actions', render: (r) => <span className="flex gap-1" onClick={(e) => e.stopPropagation()}><Button size="sm" onClick={() => nav(`/sites/${r.id}`)}>View</Button><Button size="sm" onClick={() => nav(`/sites/${r.id}/edit`)}>Edit</Button></span> },
          ]} />
      </Card>
      <Card title="All sites on the map" className="mt-5">
        <MapView sites={(all.data ?? []).map((s) => ({ id: s.id, name: s.name, geofence: s.geofence, active: s.status === 'ACTIVE' }))} onSiteClick={(id) => nav(`/sites/${id}`)} />
      </Card>
    </>
  );
}
