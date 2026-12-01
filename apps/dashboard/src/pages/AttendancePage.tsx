import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { attendanceApi } from '@/api';
import { Card, KeyValue, PageHeader, Tabs, Toolbar } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { DataTable } from '@/components/ui/DataTable';
import { FilterSelect, SearchInput } from '@/components/ui/Fields';
import { Banner, useToast } from '@/components/ui/Feedback';
import { OriginBadge, StatusBadge } from '@/components/ui/Badge';
import { Mini, attendanceColumns } from '@/components/domain/AttendanceTable';
import { useAllSites, useAllWorkers, useDebounced, usePageSize } from '@/hooks/useData';
import { toCsv } from '@/utils/calc';
import { downloadText } from '@/utils/download';
import { formatDateTime, formatHours } from '@/utils/time';
import type { AttendanceQuery, AttendanceRow, SummaryPeriod } from '@/types/api';

type View = 'records' | SummaryPeriod;

export default function AttendancePage() {
  const toast = useToast();
  const [view, setView] = useState<View>('records');
  const [f, setF] = useState({ from: '', to: '', workerId: '', siteId: '', status: '', verification: '' });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AttendanceRow | null>(null);
  const pageSize = usePageSize();
  const sites = useAllSites();
  const workers = useAllWorkers();
  const s = useDebounced(search);
  const set = (k: keyof typeof f, v: string) => { setF((p) => ({ ...p, [k]: v })); setPage(1); };
  const filter: AttendanceQuery = { from: f.from || undefined, to: f.to || undefined, workerId: f.workerId || undefined, siteId: f.siteId || undefined, status: (f.status || undefined) as never, verification: (f.verification || undefined) as never, search: s || undefined };
  const list = useQuery({ queryKey: ['attendance', 'list', filter, page, pageSize], queryFn: () => attendanceApi.list({ ...filter, page, pageSize }), placeholderData: (p) => p, enabled: view === 'records' });
  const summary = useQuery({ queryKey: ['attendance', 'summary', view, filter], queryFn: () => attendanceApi.summary({ period: view as SummaryPeriod, siteId: filter.siteId, workerId: filter.workerId, from: filter.from, to: filter.to }), enabled: view !== 'records' });
  const t = list.data?.totals;
  const anyFilter = Object.values(f).some(Boolean) || !!search;

  const exportCsv = async () => {
    try {
      if (view === 'records') {
        const rows = await attendanceApi.exportRows(filter);
        if (!rows.length) { toast.info('Nothing to export for the current filters.'); return; }
        downloadText(`attendance-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows.map((r) => ({
          record_id: r.id, worker_id: r.userId, worker: r.workerName, site: r.siteName, check_in: r.checkInAt, check_out: r.checkOutAt ?? '', check_in_lat: r.checkInLocation.lat, check_in_lng: r.checkInLocation.lng,
          check_out_lat: r.checkOutLocation?.lat ?? '', check_out_lng: r.checkOutLocation?.lng ?? '', face_match: r.faceMatch, liveness: r.liveness, mock_location: r.mockLocation ? 'YES' : 'NO',
          verification: r.verificationStatus, status: r.status, hours_counted: r.hoursCounted ? 'YES' : 'NO', hours: r.hours, overtime_hours: r.overtime, note: r.hoursNote,
        }))));
        toast.success(`Exported ${rows.length} attendance records.`);
      } else {
        const rows = summary.data ?? [];
        if (!rows.length) { toast.info('Nothing to export.'); return; }
        downloadText(`attendance-${view}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows.map((r) => ({ period: r.period, records: r.records, workers: r.workers, verified_hours: r.hours, overtime_hours: r.overtime, missing_checkouts: r.missingCheckouts, flagged: r.flagged }))));
        toast.success(`Exported ${rows.length} ${view} rows.`);
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Export failed.'); }
  };

  return (
    <>
      <PageHeader title="Attendance" subtitle="Verified check-ins and check-outs. Hours are counted only from fully verified records." actions={<Button onClick={exportCsv}><Download className="h-4 w-4" aria-hidden />Export CSV</Button>} />
      <Tabs label="Attendance views" value={view} onChange={(v) => { setView(v); setPage(1); }} tabs={[{ id: 'records', label: 'Records' }, { id: 'day', label: 'Daily' }, { id: 'week', label: 'Weekly' }, { id: 'month', label: 'Monthly' }]} />
      <Card pad={false}>
        <Toolbar>
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search worker, record…" />
          <label className="flex items-center gap-1.5 text-xs text-ink-soft">From<input type="date" aria-label="From date" value={f.from} max={f.to || undefined} onChange={(e) => set('from', e.target.value)} className="input w-auto py-1.5" /></label>
          <label className="flex items-center gap-1.5 text-xs text-ink-soft">To<input type="date" aria-label="To date" value={f.to} min={f.from || undefined} onChange={(e) => set('to', e.target.value)} className="input w-auto py-1.5" /></label>
          <FilterSelect label="Filter by site" allLabel="All sites" value={f.siteId} onChange={(v) => set('siteId', v)} options={(sites.data ?? []).map((x) => ({ value: x.id, label: x.name }))} />
          <FilterSelect label="Filter by worker" allLabel="All workers" value={f.workerId} onChange={(v) => set('workerId', v)} options={(workers.data ?? []).map((x) => ({ value: x.id, label: `${x.fullName} (${x.id})` }))} />
          {view === 'records' && <>
            <FilterSelect label="Filter by attendance status" allLabel="Any status" value={f.status} onChange={(v) => set('status', v)} options={[{ value: 'COMPLETE', label: 'Complete' }, { value: 'INCOMPLETE', label: 'Incomplete' }, { value: 'FLAGGED', label: 'Flagged' }]} />
            <FilterSelect label="Filter by verification status" allLabel="Any verification" value={f.verification} onChange={(v) => set('verification', v)} options={[{ value: 'VERIFIED', label: 'Verified' }, { value: 'REJECTED', label: 'Rejected' }, { value: 'PENDING_REVIEW', label: 'Pending review' }]} />
          </>}
          {anyFilter && <Button size="sm" variant="ghost" onClick={() => { setF({ from: '', to: '', workerId: '', siteId: '', status: '', verification: '' }); setSearch(''); setPage(1); }}>Clear filters</Button>}
        </Toolbar>

        {view === 'records' && (
          <>
            {t && <div className="grid grid-cols-2 gap-3 border-b p-3 sm:grid-cols-3 lg:grid-cols-6"><Mini label="Records" value={t.records} /><Mini label="With valid hours" value={t.countedRecords} /><Mini label="Verified hours" value={formatHours(t.hours)} /><Mini label="Overtime" value={formatHours(t.overtime)} /><Mini label="Missing check-outs" value={t.missingCheckouts} warn={t.missingCheckouts > 0} /><Mini label="Flagged" value={t.flagged} warn={t.flagged > 0} /></div>}
            <DataTable caption="Attendance records" rows={list.data?.items} rowKey={(r) => r.id} loading={list.isFetching} error={list.error} onRetry={() => list.refetch()} page={page} pageSize={pageSize} total={list.data?.total} onPage={setPage}
              columns={attendanceColumns({ onOpen: setOpen })} onRowClick={setOpen} empty={{ title: 'No attendance records', hint: anyFilter ? 'No record matches these filters.' : 'No attendance has been recorded yet.' }} />
          </>
        )}
        {view !== 'records' && (
          <DataTable caption={`${view} attendance summary`} rows={summary.data} loading={summary.isLoading} error={summary.error} onRetry={() => summary.refetch()} rowKey={(r) => r.period} empty={{ title: 'No data for this period', hint: 'Widen the date range or clear filters.' }}
            columns={[
              { key: 'p', header: view === 'day' ? 'Date' : view === 'week' ? 'Week' : 'Month', render: (r) => <span className="num font-medium">{r.period}</span> },
              { key: 'r', header: 'Records', className: 'text-right', render: (r) => <span className="num">{r.records}</span> }, { key: 'w', header: 'Workers', className: 'text-right', render: (r) => <span className="num">{r.workers}</span> },
              { key: 'h', header: 'Verified hours', className: 'text-right', render: (r) => <span className="num">{formatHours(r.hours)}</span> }, { key: 'o', header: 'Overtime', className: 'text-right', render: (r) => <span className="num">{formatHours(r.overtime)}</span> },
              { key: 'm', header: 'Missing check-outs', className: 'text-right', render: (r) => <span className={`num ${r.missingCheckouts ? 'text-warn' : ''}`}>{r.missingCheckouts}</span> }, { key: 'f', header: 'Flagged', className: 'text-right', render: (r) => <span className={`num ${r.flagged ? 'text-bad' : ''}`}>{r.flagged}</span> },
            ]} />
        )}
      </Card>

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `Attendance record ${open.id}` : ''} width="max-w-2xl" footer={<Button onClick={() => setOpen(null)}>Close</Button>}>
        {open && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2"><StatusBadge value={open.status} /><StatusBadge value={open.verificationStatus} /><OriginBadge origin={open.origin} /></div>
            <KeyValue items={[
              { label: 'Worker', value: `${open.workerName} (${open.userId})` }, { label: 'Site', value: open.siteName },
              { label: 'Check-in', value: formatDateTime(open.checkInAt, { seconds: true }) }, { label: 'Check-out', value: open.checkOutAt ? formatDateTime(open.checkOutAt, { seconds: true }) : 'Missing' },
              { label: 'Check-in coordinates', value: <span className="num">{open.checkInLocation.lat.toFixed(6)}, {open.checkInLocation.lng.toFixed(6)}</span> }, { label: 'Check-out coordinates', value: open.checkOutLocation ? <span className="num">{open.checkOutLocation.lat.toFixed(6)}, {open.checkOutLocation.lng.toFixed(6)}</span> : '—' },
              { label: 'Distance from site centre', value: <span className="num">{open.distanceFromCentreM} m ({open.insideGeofence ? 'inside' : 'outside'} geofence)</span> }, { label: 'Last synchronized', value: formatDateTime(open.syncedAt) },
              { label: 'Face match', value: <StatusBadge value={open.faceMatch} /> }, { label: 'Liveness', value: <StatusBadge value={open.liveness} /> },
              { label: 'Mock location', value: open.mockLocation ? <StatusBadge value="FAILED" label="Detected" /> : <StatusBadge value="PASSED" label="Not detected" /> }, { label: 'Check-out verified', value: open.checkOutVerified ? 'Yes' : 'No' },
              { label: 'Working hours', value: open.hoursCounted ? <span className="num">{formatHours(open.hours)}</span> : 'Not counted' }, { label: 'Overtime', value: open.hoursCounted ? <span className="num">{formatHours(open.overtime)}</span> : '—' },
            ]} />
            <Banner tone={open.hoursCounted ? 'ok' : 'warn'}>{open.hoursNote}. Hours = verified check-out − verified check-in; overtime is whatever exceeds the site's regular hours per shift.</Banner>
            {open.origin !== 'MOBILE_APP' && <Banner tone="info">This record is demo data and was not sent from a real device.</Banner>}
          </div>
        )}
      </Modal>
    </>
  );
}
