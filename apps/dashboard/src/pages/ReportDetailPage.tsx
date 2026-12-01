import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Camera, Mic } from 'lucide-react';
import { reportsApi } from '@/api';
import { Card, KeyValue, PageHeader } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Badge, OriginBadge, StatusBadge } from '@/components/ui/Badge';
import { TextArea } from '@/components/ui/Fields';
import { Banner, ErrorState, Spinner } from '@/components/ui/Feedback';
import { useAllWorkers } from '@/hooks/useData';
import { useAction } from '@/hooks/useMutationToast';
import { formatDateTime } from '@/utils/time';

export default function ReportDetailPage() {
  const { id = '' } = useParams();
  const [reviewing, setReviewing] = useState(false);
  const [note, setNote] = useState('');
  const q = useQuery({ queryKey: ['reports', 'detail', id], queryFn: () => reportsApi.get(id) });
  const workers = useAllWorkers();
  const review = useAction(reportsApi.review, { success: 'Report marked as reviewed.', invalidate: ['reports', 'audit'], onSuccess: () => { setReviewing(false); setNote(''); } });
  if (q.isLoading) return <Spinner label="Loading report" />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data;
  const nameOf = (uid: string) => workers.data?.find((w) => w.id === uid)?.fullName ?? uid;
  return (
    <>
      <PageHeader title={`Shift report ${r.shiftIdentifier}`} back={{ to: '/shift-reports?tab=archive', label: 'Reports archive' }}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="num">{r.id}</span><span>·</span><Link to={`/sites/${r.siteId}`} className="hover:underline">{r.siteName}</Link><StatusBadge value={r.status} /><OriginBadge origin={r.origin} />{r.hasIncident && <Badge tone="bad">Incident</Badge>}{r.hasEquipmentFailure && <Badge tone="warn">Equipment failure</Badge>}</span>}
        actions={r.status !== 'REVIEWED' ? <Button variant="primary" onClick={() => setReviewing(true)}>Mark as reviewed</Button> : undefined} />
      {r.origin !== 'MOBILE_APP' && <div className="mb-4"><Banner tone="info">{r.origin === 'DASHBOARD_DEMO' ? 'This report was typed into the dashboard demo form.' : 'This report is seeded demo data.'} It was not submitted by a real mobile user.</Banner></div>}
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <Card title="Work completed"><p className="whitespace-pre-wrap text-sm">{r.workCompleted}</p></Card>
          <Card title="Equipment status" pad={false}>
            <ul className="divide-y">{r.equipment.map((e) => <li key={e.name} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"><span><span className="text-sm font-medium">{e.name}</span>{e.note && <span className="block text-xs text-ink-soft">{e.note}</span>}</span><StatusBadge value={e.condition} /></li>)}</ul>
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            <ListCard title="Incidents" items={r.incidents} tone="bad" /><ListCard title="HSE events" items={r.hseEvents} />
            <ListCard title="Delays" items={r.delays} /><ListCard title="Delay causes" items={r.delayCauses} />
          </div>
          <Card title="Attachments">
            {r.attachments.length === 0 ? <p className="text-sm text-ink-soft">No photographs or voice notes were attached.</p> : (
              <ul className="grid gap-2 sm:grid-cols-2">{r.attachments.map((a) => (
                <li key={a.id} className="flex items-center gap-3 rounded-md border p-3">{a.kind === 'PHOTO' ? <Camera className="h-5 w-5 text-ink-mute" aria-hidden /> : <Mic className="h-5 w-5 text-ink-mute" aria-hidden />}
                  <span className="min-w-0"><span className="block truncate text-sm">{a.fileName}</span><span className="text-xs text-ink-mute">{a.kind === 'PHOTO' ? 'Photograph' : `Voice note${a.durationSec ? ` · ${a.durationSec}s` : ''}`} · {a.placeholder ? 'file not stored in demo mode' : 'stored'}</span></span></li>
              ))}</ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Report details"><KeyValue items={[
            { label: 'Report ID', value: <span className="num">{r.id}</span> }, { label: 'Site', value: `${r.siteName} (${r.siteId})` }, { label: 'Shift identifier', value: <span className="num">{r.shiftIdentifier}</span> },
            { label: 'Window start', value: formatDateTime(r.windowStart) }, { label: 'Window end', value: formatDateTime(r.windowEnd) }, { label: 'Submitted', value: formatDateTime(r.submittedAt) }, { label: 'Submitted by', value: r.submittedByName ?? '—' },
            { label: r.progressMetric.label, value: <span className="num">{r.progressMetric.value} {r.progressMetric.unit}</span> }, { label: 'Manpower on site', value: <span className="num">{r.manpowerOnSite}</span> },
          ]} /></Card>
          <Card title={`Manpower from verified attendance (${r.manpowerWorkerIds.length})`}>
            <ul className="flex flex-wrap gap-1.5">{r.manpowerWorkerIds.map((w) => <li key={w}><Link to={`/workforce/${w}`} className="rounded-full border px-2 py-0.5 text-xs hover:border-brand">{nameOf(w)}</Link></li>)}</ul>
            <p className="mt-2 text-xs text-ink-mute">Derived from verified attendance overlapping the reporting window. Never typed in manually.</p>
          </Card>
          {r.status === 'REVIEWED' && <Card title="Review"><KeyValue items={[{ label: 'Reviewed', value: formatDateTime(r.reviewedAt) }, { label: 'Note', value: r.reviewNote ?? '—' }]} /></Card>}
        </div>
      </div>
      <Modal open={reviewing} onClose={() => setReviewing(false)} title="Mark report as reviewed" footer={<><Button onClick={() => setReviewing(false)}>Cancel</Button><Button variant="primary" loading={review.isPending} onClick={() => review.mutate(r.id, note)}>Mark reviewed</Button></>}>
        <TextArea label="Review note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </>
  );
}

function ListCard({ title, items, tone }: { title: string; items: string[]; tone?: 'bad' }) {
  return <Card title={title}>{items.length === 0 ? <p className="text-sm text-ink-mute">None reported.</p> : <ul className={`list-disc space-y-1 pl-5 text-sm ${tone === 'bad' ? 'text-bad' : ''}`}>{items.map((i) => <li key={i}>{i}</li>)}</ul>}</Card>;
}
