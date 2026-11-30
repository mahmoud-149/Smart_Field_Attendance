import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { reportsApi } from '@/api';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Badge, OriginBadge, StatusBadge } from '@/components/ui/Badge';
import type { ReportQuery, ReportRow } from '@/types/api';
import { formatDateTime } from '@/utils/time';
import { usePageSize } from '@/hooks/useData';

export const reportColumns = (showSite = true): Column<ReportRow>[] => [
  { key: 'id', header: 'Report', render: (r) => <span><span className="num font-medium">{r.shiftIdentifier}</span><span className="block text-xs text-ink-mute">{r.id}</span></span> },
  ...(showSite ? [{ key: 'site', header: 'Site', render: (r: ReportRow) => r.siteName, hideBelow: 'md' as const }] : []),
  { key: 'win', header: 'Reporting window', hideBelow: 'lg', render: (r) => <span className="num text-xs">{formatDateTime(r.windowStart)} → {formatDateTime(r.windowEnd)}</span> },
  { key: 'sub', header: 'Submitted', render: (r) => <span className="num">{formatDateTime(r.submittedAt)}<span className="block text-xs text-ink-mute">{r.submittedByName}</span></span> },
  { key: 'man', header: 'Manpower', className: 'text-right', render: (r) => <span className="num">{r.manpowerOnSite}</span> },
  { key: 'prog', header: 'Progress', className: 'text-right', hideBelow: 'md', render: (r) => <span className="num">{r.progressMetric.value} {r.progressMetric.unit}</span> },
  { key: 'flags', header: 'Highlights', render: (r) => <span className="flex flex-wrap gap-1">{r.hasIncident && <Badge tone="bad">Incident</Badge>}{r.hasEquipmentFailure && <Badge tone="warn">Equipment failure</Badge>}{r.delays.length > 0 && <Badge tone="info">Delay</Badge>}</span> },
  { key: 'org', header: 'Origin', hideBelow: 'lg', render: (r) => <OriginBadge origin={r.origin} /> },
  { key: 'st', header: 'Status', render: (r) => <StatusBadge value={r.status} /> },
];

export function ReportsTable({ filter, showSite = true, caption }: { filter: ReportQuery; showSite?: boolean; caption: string }) {
  const nav = useNavigate();
  const [page, setPage] = useState(1);
  const pageSize = usePageSize();
  const q = useQuery({ queryKey: ['reports', 'embedded', filter, page, pageSize], queryFn: () => reportsApi.list({ ...filter, page, pageSize }), placeholderData: (p) => p });
  return <DataTable caption={caption} columns={reportColumns(showSite)} rows={q.data?.items} rowKey={(r) => r.id} loading={q.isFetching} error={q.error} onRetry={() => q.refetch()} onRowClick={(r) => nav(`/shift-reports/${r.id}`)}
    page={page} pageSize={pageSize} total={q.data?.total} onPage={setPage} empty={{ title: 'No shift reports', hint: 'No report matches this view.' }} />;
}
