import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { workersApi } from '@/api';
import { Card, PageHeader, Toolbar } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput } from '@/components/ui/Fields';
import { StatusBadge } from '@/components/ui/Badge';
import { WorkerFormModal, DEPARTMENTS } from '@/components/domain/WorkerFormModal';
import { useAllSites, useDebounced, usePageSize } from '@/hooks/useData';
import { formatDate } from '@/utils/time';

export default function WorkforcePage() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const active = sp.get('active') ?? '';
  const siteId = sp.get('site') ?? '';
  const enrollment = sp.get('enrollment') ?? '';
  const department = sp.get('department') ?? '';
  const setF = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); setPage(1); };
  const pageSize = usePageSize();
  const s = useDebounced(search);
  const sites = useAllSites();
  const q = useQuery({
    queryKey: ['workers', 'list', s, active, siteId, enrollment, department, page, pageSize],
    queryFn: () => workersApi.list({ search: s, active: (active || undefined) as 'active' | 'inactive' | undefined, siteId: siteId || undefined, enrollment: (enrollment || undefined) as never, department: department || undefined, page, pageSize }),
    placeholderData: (p) => p,
  });
  return (
    <>
      <PageHeader title="Workforce" subtitle="Registered workers, their site assignments and face-enrollment status." actions={<Button variant="primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden />Add worker</Button>} />
      <Card pad={false}>
        <Toolbar>
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name, ID, employee no., phone…" />
          <FilterSelect label="Filter by status" allLabel="Active and inactive" value={active} onChange={(v) => setF('active', v)} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
          <FilterSelect label="Filter by site" allLabel="All sites" value={siteId} onChange={(v) => setF('site', v)} options={(sites.data ?? []).map((x) => ({ value: x.id, label: x.name }))} />
          <FilterSelect label="Filter by enrollment" allLabel="Any enrollment" value={enrollment} onChange={(v) => setF('enrollment', v)} options={[{ value: 'ENROLLED', label: 'Enrolled' }, { value: 'PENDING', label: 'Pending' }, { value: 'RE_ENROLL_REQUIRED', label: 'Re-enroll required' }, { value: 'NOT_ENROLLED', label: 'Not enrolled' }]} />
          <FilterSelect label="Filter by department" allLabel="All departments" value={department} onChange={(v) => setF('department', v)} options={DEPARTMENTS.map((d) => ({ value: d, label: d }))} />
        </Toolbar>
        <DataTable caption="Workers" rows={q.data?.items} rowKey={(r) => r.id} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()} onRowClick={(r) => nav(`/workforce/${r.id}`)}
          page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage} empty={{ title: 'No workers match', hint: 'Adjust the search or filters, or add a worker.' }}
          columns={[
            { key: 'id', header: 'Worker ID', render: (r) => <span className="num font-medium">{r.id}</span> },
            { key: 'n', header: 'Full Name', render: (r) => <span className="font-medium">{r.fullName}</span> },
            { key: 'e', header: 'Employee No.', hideBelow: 'md', render: (r) => <span className="num">{r.employeeNumber}</span> },
            { key: 'p', header: 'Phone', hideBelow: 'lg', render: (r) => <span className="num">{r.phone}</span> },
            { key: 'm', header: 'Email', hideBelow: 'lg', render: (r) => r.email },
            { key: 'j', header: 'Job Title', hideBelow: 'md', render: (r) => r.jobTitle },
            { key: 'd', header: 'Department', hideBelow: 'lg', render: (r) => r.department },
            { key: 's', header: 'Assigned Sites', hideBelow: 'md', render: (r) => (r.assignedSiteNames.length ? r.assignedSiteNames.join(', ') : <span className="text-ink-mute">None</span>) },
            { key: 'cs', header: 'Current Status', render: (r) => <StatusBadge value={r.currentStatus} /> },
            { key: 'en', header: 'Enrollment', render: (r) => <StatusBadge value={r.enrollmentStatus} /> },
            { key: 'rg', header: 'Registered', hideBelow: 'lg', render: (r) => formatDate(r.registeredAt) },
          ]} />
      </Card>
      <WorkerFormModal open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
