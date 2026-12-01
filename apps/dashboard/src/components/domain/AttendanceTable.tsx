import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { attendanceApi } from '@/api';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { StatusBadge, OriginBadge } from '@/components/ui/Badge';
import type { AttendanceQuery, AttendanceRow } from '@/types/api';
import { formatDateTime, formatHours } from '@/utils/time';
import { usePageSize } from '@/hooks/useData';

export const attendanceColumns = (opts: { showWorker?: boolean; showSite?: boolean; onOpen?: (r: AttendanceRow) => void } = {}): Column<AttendanceRow>[] => {
  const { showWorker = true, showSite = true, onOpen } = opts;
  const cols: (Column<AttendanceRow> | false)[] = [
    { key: 'id', header: 'Record ID', render: (r) => onOpen ? <button className="num text-brand hover:underline" onClick={(e) => { e.stopPropagation(); onOpen(r); }}>{r.id}</button> : <span className="num">{r.id}</span> },
    showWorker && { key: 'w', header: 'Worker', render: (r) => <Link to={`/workforce/${r.userId}`} onClick={(e) => e.stopPropagation()} className="font-medium hover:underline">{r.workerName}<span className="block text-xs font-normal text-ink-mute">{r.userId}</span></Link> },
    showSite && { key: 's', header: 'Site', render: (r) => r.siteName, hideBelow: 'md' },
    { key: 'in', header: 'Check-in', render: (r) => <span className="num">{formatDateTime(r.checkInAt)}</span> },
    { key: 'out', header: 'Check-out', render: (r) => (r.checkOutAt ? <span className="num">{formatDateTime(r.checkOutAt)}</span> : <span className="text-warn">Missing</span>) },
    { key: 'face', header: 'Face', render: (r) => <StatusBadge value={r.faceMatch} />, hideBelow: 'lg' },
    { key: 'live', header: 'Liveness', render: (r) => <StatusBadge value={r.liveness} />, hideBelow: 'lg' },
    { key: 'mock', header: 'Mock location', render: (r) => (r.mockLocation ? <StatusBadge value="FAILED" label="Detected" /> : <StatusBadge value="PASSED" label="Clean" />), hideBelow: 'lg' },
    { key: 'ver', header: 'Verification', render: (r) => <StatusBadge value={r.verificationStatus} /> },
    { key: 'hrs', header: 'Hours', className: 'text-right', render: (r) => <span className="num" title={r.hoursNote}>{r.hoursCounted ? formatHours(r.hours) : '—'}</span> },
    { key: 'ot', header: 'Overtime', className: 'text-right', hideBelow: 'md', render: (r) => <span className="num">{r.hoursCounted && r.overtime > 0 ? formatHours(r.overtime) : '—'}</span> },
    { key: 'st', header: 'Status', render: (r) => <StatusBadge value={r.status} /> },
  ];
  return cols.filter(Boolean) as Column<AttendanceRow>[];
};

/** Self-paging attendance list for fixed filters (used on site and worker detail pages). */
export function AttendanceTable({ filter, showWorker, showSite, onOpen, caption }: { filter: AttendanceQuery; showWorker?: boolean; showSite?: boolean; onOpen?: (r: AttendanceRow) => void; caption: string }) {
  const [page, setPage] = useState(1);
  const pageSize = usePageSize();
  const q = useQuery({ queryKey: ['attendance', 'embedded', filter, page, pageSize], queryFn: () => attendanceApi.list({ ...filter, page, pageSize }), placeholderData: (p) => p });
  return (
    <>
      {q.data && (
        <div className="grid grid-cols-2 gap-3 border-b p-3 sm:grid-cols-4">
          <Mini label="Records" value={q.data.totals.records} /><Mini label="Verified hours" value={formatHours(q.data.totals.hours)} /><Mini label="Overtime" value={formatHours(q.data.totals.overtime)} /><Mini label="Missing check-outs" value={q.data.totals.missingCheckouts} warn={q.data.totals.missingCheckouts > 0} />
        </div>
      )}
      <DataTable caption={caption} columns={attendanceColumns({ showWorker, showSite, onOpen })} rows={q.data?.items} rowKey={(r) => r.id} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()}
        page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage} empty={{ title: 'No attendance records', hint: 'No records match this view yet.' }} />
    </>
  );
}

export function Mini({ label, value, warn }: { label: string; value: React.ReactNode; warn?: boolean }) {
  return <div><div className="text-xs text-ink-mute">{label}</div><div className={`num text-lg font-semibold ${warn ? 'text-warn' : ''}`}>{value}</div></div>;
}
