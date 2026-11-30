import { useEffect, useMemo, useState } from 'react';
import { useAction } from '@/hooks/useMutationToast';
import { sessionsApi } from '@/api';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { SelectField, TextArea, TextField } from '@/components/ui/Fields';
import { Banner } from '@/components/ui/Feedback';
import { useAllSites, useAllVehicles, useAllWorkers } from '@/hooks/useData';
import { fieldErrors } from '@/hooks/useMutationToast';
import { humanize } from '@/components/ui/Badge';
import type { FuelLevel, MaintenanceCategory, Priority } from '@/types/models';
import type { VehicleSessionRow } from '@/types/api';

const FUEL: FuelLevel[] = ['EMPTY', 'QUARTER', 'HALF', 'THREE_QUARTERS', 'FULL'];
const SLOTS = ['FRONT', 'REAR', 'LEFT', 'RIGHT', 'DASHBOARD'] as const;
const AREAS = ['Front bumper', 'Rear bumper', 'Left side', 'Right side', 'Windshield', 'Tyres', 'Underbody'];
const CATS: MaintenanceCategory[] = ['ENGINE_PROBLEM', 'TIRE_DAMAGE', 'BRAKE_PROBLEM', 'WARNING_LIGHT', 'MECHANICAL_ISSUE', 'OTHER'];
const PRIOS: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const fuelOpts = FUEL.map((f) => ({ value: f, label: humanize(f) }));
const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

export function StartSessionModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const vehicles = useAllVehicles();
  const workers = useAllWorkers();
  const sites = useAllSites();
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [odo, setOdo] = useState('');
  const [fuel, setFuel] = useState<FuelLevel>('FULL');
  const [warn, setWarn] = useState(false);
  const [dmg, setDmg] = useState(false);
  const [desc, setDesc] = useState('');
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const vehicle = vehicles.data?.find((v) => v.id === vehicleId);
  const site = sites.data?.find((s) => s.id === vehicle?.currentSiteId);
  useEffect(() => { if (open) { setVehicleId(''); setDriverId(''); setLat(''); setLng(''); setOdo(''); setFuel('FULL'); setWarn(false); setDmg(false); setDesc(''); setPhotos({}); setErrs({}); setFormErr(null); } }, [open]);
  useEffect(() => {
    if (!vehicle) return;
    setOdo(String(vehicle.odometerKm)); setFuel(vehicle.fuelLevel);
    const p = vehicle.lastKnownLocation ?? site?.geofence;
    if (p) { setLat(String(+p.lat.toFixed(6))); setLng(String(+p.lng.toFixed(6))); }
  }, [vehicle?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = useMemo(() => new Set((vehicles.data ?? []).filter((v) => v.status === 'IN_USE' && v.assignedDriverId).map((v) => v.assignedDriverId!)), [vehicles.data]);
  const save = useAction(sessionsApi.start, { success: (s) => `Session ${s.id} started: ${s.driverName} claimed ${s.plateNumber} (demo).`, invalidate: ['vehicles', 'sessions', 'audit', 'live'], silentError: true, onSuccess: onClose });
  const submit = async () => {
    setErrs({}); setFormErr(null);
    try {
      await save.mutateAsync({ vehicleId, driverId, siteId: vehicle?.currentSiteId ?? null, startLocation: { lat: num(lat), lng: num(lng) },
        preTrip: { photos: SLOTS.filter((s) => photos[s]).map((s) => ({ slot: s, fileName: photos[s] })), odometerKm: num(odo), fuelLevel: fuel, warningLightsOn: warn, existingDamage: dmg, issueDescription: desc } });
    } catch (e) { setErrs(fieldErrors(e)); setFormErr(e instanceof Error ? e.message : 'Could not start the session.'); }
  };
  return (
    <Modal open={open} onClose={onClose} width="max-w-3xl" title="Start vehicle session (demo)" description="Simulates a driver claiming a vehicle after a pre-trip inspection in the mobile app. Recorded as demo data."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={submit} disabled={!vehicleId || !driverId}>Claim vehicle & start session</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Vehicle" required placeholder="Choose a vehicle…" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} error={errs.vehicleId}
          options={(vehicles.data ?? []).filter((v) => v.isActive).map((v) => ({ value: v.id, label: `${v.plateNumber} · ${v.make} ${v.model} · ${humanize(v.status)}` }))} hint="Vehicles that are not Available are listed too so the double-claim protection can be shown." />
        <SelectField label="Driver" required placeholder="Choose a driver…" value={driverId} onChange={(e) => setDriverId(e.target.value)} error={errs.driverId}
          options={(workers.data ?? []).filter((w) => w.isActive && w.jobTitle.toLowerCase().includes('driver')).map((w) => ({ value: w.id, label: `${w.fullName} (${w.id})${busy.has(w.id) ? ' · has a vehicle' : ''}` }))} />
        <TextField label="Start latitude" type="number" step="any" value={lat} onChange={(e) => setLat(e.target.value)} error={errs.startLocation} />
        <TextField label="Start longitude" type="number" step="any" value={lng} onChange={(e) => setLng(e.target.value)} />
        <TextField label="Initial odometer (km)" type="number" step="any" required value={odo} onChange={(e) => setOdo(e.target.value)} error={errs.odometerKm} hint={vehicle ? `Last recorded: ${vehicle.odometerKm} km` : undefined} />
        <SelectField label="Fuel level" value={fuel} onChange={(e) => setFuel(e.target.value as FuelLevel)} options={fuelOpts} />
        <fieldset className="sm:col-span-2"><legend className="label">Required photographs (four exterior + dashboard)</legend>
          <div className="grid gap-2 sm:grid-cols-5">{SLOTS.map((s) => (
            <div key={s}><label htmlFor={`ph-${s}`} className="text-xs text-ink-soft">{s.charAt(0) + s.slice(1).toLowerCase()}{photos[s] ? ' ✓' : ''}</label>
              <input id={`ph-${s}`} type="file" accept="image/*" className="input px-1 py-1 text-xs" onChange={(e) => setPhotos((p) => ({ ...p, [s]: e.target.files?.[0]?.name ?? '' }))} /></div>))}</div>
          {errs.photos && <p role="alert" className="mt-1 text-xs text-bad">{errs.photos}</p>}
          <p className="mt-1 text-xs text-ink-mute">Demo mode records file names only; no images are stored.</p>
        </fieldset>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={warn} onChange={(e) => setWarn(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--c-brand))]" />A warning light is on</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={dmg} onChange={(e) => setDmg(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--c-brand))]" />Existing damage is present</label>
        {(warn || dmg) && <TextArea className="sm:col-span-2" label="Describe the issue" required value={desc} onChange={(e) => setDesc(e.target.value)} error={errs.issueDescription} />}
        {formErr && <div className="sm:col-span-2"><Banner tone="bad">{formErr}</Banner></div>}
      </div>
    </Modal>
  );
}

export function EndSessionModal({ session, onClose }: { session: VehicleSessionRow | null; onClose: () => void }) {
  const sites = useAllSites();
  const [odo, setOdo] = useState('');
  const [fuel, setFuel] = useState<FuelLevel>('HALF');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [photo, setPhoto] = useState('');
  const [damaged, setDamaged] = useState<Record<string, boolean>>({});
  const [issue, setIssue] = useState('');
  const [cat, setCat] = useState('');
  const [prio, setPrio] = useState<Priority>('MEDIUM');
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  useEffect(() => {
    if (!session) return;
    setOdo(String(session.startOdometerKm)); setFuel('HALF'); setPhoto(''); setDamaged({}); setIssue(''); setCat(''); setPrio('MEDIUM'); setErrs({}); setFormErr(null);
    const dest = sites.data?.find((s) => s.id === session.siteId)?.geofence ?? session.startLocation;
    setLat(String(+dest.lat.toFixed(6))); setLng(String(+dest.lng.toFixed(6)));
  }, [session?.id, sites.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useAction(sessionsApi.end, { success: (r) => `${r.session.plateNumber} released after ${r.distanceKm} km.${r.alert ? ` Maintenance alert ${r.alert.id} raised.` : ''}`, invalidate: ['vehicles', 'sessions', 'maintenance', 'events', 'audit', 'live'], silentError: true, onSuccess: onClose });
  const submit = async () => {
    setErrs({}); setFormErr(null);
    try {
      await save.mutateAsync({ sessionId: session!.id, endLocation: { lat: num(lat), lng: num(lng) }, finalOdometerKm: num(odo), dashboardPhotoFileName: photo, fuelLevel: fuel,
        damageChecklist: AREAS.map((a) => ({ area: a, damaged: !!damaged[a] })), reportedIssues: issue.trim() ? [issue.trim()] : [], issueCategory: (cat || undefined) as MaintenanceCategory | undefined, issuePriority: prio });
    } catch (e) { setErrs(fieldErrors(e)); setFormErr(e instanceof Error ? e.message : 'Could not end the session.'); }
  };
  const dist = num(odo) - (session?.startOdometerKm ?? 0);
  return (
    <Modal open={!!session} onClose={onClose} width="max-w-2xl" title={session ? `Release ${session.plateNumber}` : ''} description="Post-trip inspection. Ending the session stops trip tracking and frees the vehicle."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={submit}>End session & submit inspection</Button></>}>
      {session && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={`Final odometer (km), started at ${session.startOdometerKm}`} type="number" step="any" required value={odo} onChange={(e) => setOdo(e.target.value)} error={errs.finalOdometerKm} hint={Number.isFinite(dist) ? (dist < 0 ? 'Negative distance is not allowed.' : `Distance driven: ${Math.round(dist * 100) / 100} km`) : undefined} />
          <SelectField label="Fuel level" value={fuel} onChange={(e) => setFuel(e.target.value as FuelLevel)} options={fuelOpts} />
          <TextField label="End latitude" type="number" step="any" value={lat} onChange={(e) => setLat(e.target.value)} error={errs.endLocation} />
          <TextField label="End longitude" type="number" step="any" value={lng} onChange={(e) => setLng(e.target.value)} />
          <div className="sm:col-span-2"><label htmlFor="end-photo" className="label">Final dashboard photograph <span className="text-bad" aria-hidden>*</span></label>
            <input id="end-photo" type="file" accept="image/*" className="input" onChange={(e) => setPhoto(e.target.files?.[0]?.name ?? '')} />{errs.dashboardPhoto && <p role="alert" className="mt-1 text-xs text-bad">{errs.dashboardPhoto}</p>}</div>
          <fieldset className="sm:col-span-2"><legend className="label">Damage checklist</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{AREAS.map((a) => <label key={a} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!damaged[a]} onChange={(e) => setDamaged((d) => ({ ...d, [a]: e.target.checked }))} className="h-4 w-4 accent-[rgb(var(--c-brand))]" />{a}</label>)}</div></fieldset>
          <TextArea className="sm:col-span-2" label="Reported issue (leave empty if none)" value={issue} onChange={(e) => setIssue(e.target.value)} error={errs.reportedIssues} hint="Reporting an issue automatically raises a maintenance alert." />
          {issue.trim() && <><SelectField label="Problem category" required placeholder="Choose…" value={cat} onChange={(e) => setCat(e.target.value)} options={CATS.map((c) => ({ value: c, label: humanize(c) }))} error={errs.issueCategory} />
            <SelectField label="Priority" value={prio} onChange={(e) => setPrio(e.target.value as Priority)} options={PRIOS.map((p) => ({ value: p, label: humanize(p) }))} hint="Critical withholds the vehicle from service immediately." /></>}
          {formErr && <div className="sm:col-span-2"><Banner tone="bad">{formErr}</Banner></div>}
        </div>
      )}
    </Modal>
  );
}
