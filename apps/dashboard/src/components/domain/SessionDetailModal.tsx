import { useQuery } from '@tanstack/react-query';
import { sessionsApi } from '@/api';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { KeyValue } from '@/components/ui/Layout';
import { OriginBadge, StatusBadge } from '@/components/ui/Badge';
import { Banner, Spinner } from '@/components/ui/Feedback';
import { MapView } from '@/components/maps/MapView';
import { InspectionCard } from './InspectionCard';
import type { VehicleSessionRow } from '@/types/api';
import { formatDateTime, formatDuration } from '@/utils/time';

export function SessionDetailModal({ session, onClose }: { session: VehicleSessionRow | null; onClose: () => void }) {
  const id = session?.id;
  const insp = useQuery({ queryKey: ['sessions', 'insp', id], queryFn: () => sessionsApi.inspections(id!), enabled: !!id });
  const trips = useQuery({ queryKey: ['sessions', 'trips', id], queryFn: () => sessionsApi.trips(id!), enabled: !!id, refetchInterval: session?.status === 'ACTIVE' ? 6000 : false });
  const s = session;
  const path = (trips.data ?? []).map((t) => ({ lat: t.lat, lng: t.lng }));
  return (
    <Modal open={!!s} onClose={onClose} title={s ? `Vehicle session ${s.id}` : ''} width="max-w-3xl" footer={<Button onClick={onClose}>Close</Button>}>
      {s && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2"><StatusBadge value={s.status} /><OriginBadge origin={s.origin} /></div>
          <KeyValue items={[
            { label: 'Vehicle', value: s.plateNumber }, { label: 'Driver', value: s.driverName }, { label: 'Session start', value: formatDateTime(s.startedAt) }, { label: 'Session end', value: s.endedAt ? formatDateTime(s.endedAt) : 'Still active' },
            { label: 'Start location', value: <span className="num">{s.startLocation.lat.toFixed(5)}, {s.startLocation.lng.toFixed(5)}</span> }, { label: 'End location', value: s.endLocation ? <span className="num">{s.endLocation.lat.toFixed(5)}, {s.endLocation.lng.toFixed(5)}</span> : '—' },
            { label: 'Odometer', value: <span className="num">{s.startOdometerKm.toLocaleString()} → {s.endOdometerKm != null ? s.endOdometerKm.toLocaleString() : '…'} km</span> }, { label: 'Distance driven', value: <span className="num">{s.distanceKm != null ? `${s.distanceKm} km` : 'In progress'}</span> },
            { label: 'Duration', value: s.durationMs != null ? formatDuration(s.durationMs) : '—' }, { label: 'Site', value: s.siteName ?? '—' },
          ]} />
          <section><h3 className="mb-2 text-sm font-semibold">Trip points ({path.length})</h3>
            {trips.isLoading ? <Spinner /> : path.length > 1 ? <MapView height={280} path={path} /> : <p className="text-sm text-ink-soft">Not enough points to draw a trip yet.</p>}
            {s.origin === 'DEMO_SEED' || s.status === 'ACTIVE' ? <p className="mt-1 text-xs text-ink-mute">Trip points are DEMO / SIMULATED coordinates, not real GPS tracking. Tracking stops when the session is released.</p> : null}
          </section>
          <section><h3 className="mb-2 text-sm font-semibold">Inspections</h3>
            {insp.isLoading ? <Spinner /> : <div className="space-y-3">{(insp.data ?? []).map((i) => <InspectionCard key={i.id} i={i} />)}{insp.data?.length === 0 && <Banner tone="info">No inspection was recorded for this session.</Banner>}</div>}
          </section>
        </div>
      )}
    </Modal>
  );
}
