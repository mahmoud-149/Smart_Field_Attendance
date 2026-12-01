import { Camera } from 'lucide-react';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import type { Inspection } from '@/types/models';
import { formatDateTime } from '@/utils/time';

export function InspectionCard({ i }: { i: Inspection & { plateNumber?: string; driverName?: string } }) {
  const pre = i.type === 'PRE_TRIP';
  const issue = i.reportedIssues.length > 0 || (!!i.issueDescription && (i.warningLightsOn || i.existingDamage));
  return (
    <div className="rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Badge tone={pre ? 'info' : 'brand'}>{pre ? 'Pre-trip' : 'Post-trip'}</Badge><span className="num text-sm font-medium">{i.id}</span>{i.plateNumber && <span className="text-xs text-ink-mute">{i.plateNumber}</span>}</div>
        <span className="num text-xs text-ink-mute">{formatDateTime(i.performedAt)}{i.driverName ? ` · ${i.driverName}` : ''}</span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-ink-mute">{pre ? 'Initial odometer' : 'Final odometer'}</dt><dd className="num">{i.odometerKm.toLocaleString()} km</dd></div>
        <div><dt className="text-xs text-ink-mute">Fuel level</dt><dd>{i.fuelLevel ? i.fuelLevel.replace('_', ' ').toLowerCase() : '—'}</dd></div>
        {pre && <><div><dt className="text-xs text-ink-mute">Warning lights</dt><dd>{i.warningLightsOn ? <StatusBadge value="FAILED" label="On" /> : <StatusBadge value="PASSED" label="Off" />}</dd></div>
          <div><dt className="text-xs text-ink-mute">Existing damage</dt><dd>{i.existingDamage ? <StatusBadge value="FAILED" label="Reported" /> : <StatusBadge value="PASSED" label="None" />}</dd></div></>}
      </dl>
      {!pre && i.damageChecklist.length > 0 && (
        <div className="mt-3"><div className="text-xs text-ink-mute">Damage checklist</div>
          <ul className="mt-1 flex flex-wrap gap-1.5">{i.damageChecklist.map((d) => <li key={d.area}><Badge tone={d.damaged ? 'bad' : 'ok'}>{d.area}: {d.damaged ? 'damaged' : 'ok'}</Badge></li>)}</ul></div>
      )}
      {issue && <p className="mt-3 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">{i.issueDescription ?? i.reportedIssues.join(' ')}</p>}
      <div className="mt-3"><div className="text-xs text-ink-mute">Photographs ({i.photos.length})</div>
        <ul className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-5">{i.photos.map((p) => (
          <li key={p.id} title={p.placeholder ? 'Demo mode: no image file stored' : p.fileName} className="flex flex-col items-center gap-1 rounded-md border border-dashed bg-canvas px-2 py-3 text-center">
            {p.url ? <img src={p.url} alt={`${p.slot} photo`} className="h-16 w-full rounded object-cover" /> : <Camera className="h-5 w-5 text-ink-mute" aria-hidden />}
            <span className="text-[11px] font-medium">{p.slot.charAt(0) + p.slot.slice(1).toLowerCase()}</span><span className="w-full truncate text-[10px] text-ink-mute">{p.placeholder ? 'placeholder' : p.fileName}</span>
          </li>))}</ul></div>
    </div>
  );
}
