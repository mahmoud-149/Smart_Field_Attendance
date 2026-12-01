import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check } from 'lucide-react';
import { sitesApi } from '@/api';
import { Card, KeyValue, PageHeader } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { FormError, SelectField, TextArea, TextField } from '@/components/ui/Fields';
import { Banner, ErrorState, Spinner, useToast } from '@/components/ui/Feedback';
import { GeofencePicker } from '@/components/maps/GeofencePicker';
import { MapView } from '@/components/maps/MapView';
import { WorkerPicker, type Pick } from '@/components/domain/WorkerPicker';
import { useAllWorkers } from '@/hooks/useData';
import { fieldErrors } from '@/hooks/useMutationToast';
import { hasMapsKey } from '@/config';
import { shiftsPerDay } from '@/utils/time';
import type { SiteCreateInput } from '@/types/api';

const num = (m: string) => z.number({ invalid_type_error: m, required_error: m });
const schema = z.object({
  name: z.string().trim().min(3, 'Enter a site name of at least 3 characters.').max(80),
  locationLabel: z.string().trim().min(2, 'Enter the location (area, governorate).').max(120),
  description: z.string().max(500, 'Keep the description under 500 characters.'),
  lat: num('Enter a latitude.').min(-90, 'Latitude must be between -90 and 90.').max(90, 'Latitude must be between -90 and 90.'),
  lng: num('Enter a longitude.').min(-180, 'Longitude must be between -180 and 180.').max(180, 'Longitude must be between -180 and 180.'),
  radiusMeters: num('Enter the radius in meters.').positive('Radius must be greater than 0.').max(50000, 'Radius cannot exceed 50,000 m.'),
  shiftLengthHours: num('Choose the shift length.').refine((n) => [4, 6, 8, 12, 24].includes(n), 'Choose 4, 6, 8, 12 or 24 hours.'),
  firstShiftStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:mm, e.g. 06:00.'),
  regularHoursPerShift: num('Enter regular hours.').positive('Must be greater than 0.'),
  reportGraceMinutes: num('Enter minutes.').min(0, 'Cannot be negative.').max(240, 'Maximum 240 minutes.'),
  lateToleranceMinutes: num('Enter minutes.').min(0, 'Cannot be negative.').max(120, 'Maximum 120 minutes.'),
}).refine((v) => v.regularHoursPerShift <= v.shiftLengthHours, { path: ['regularHoursPerShift'], message: 'Regular hours cannot exceed the shift length.' });
type Form = z.infer<typeof schema>;

const STEPS = ['Site details', 'Location & geofence', 'Workers', 'Shift rules', 'Review'] as const;
const STEP_FIELDS: (keyof Form)[][] = [['name', 'locationLabel', 'description'], ['lat', 'lng', 'radiusMeters'], [], ['shiftLengthHours', 'firstShiftStart', 'regularHoursPerShift', 'reportGraceMinutes', 'lateToleranceMinutes'], []];

export default function SiteFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const workers = useAllWorkers();
  const existing = useQuery({ queryKey: ['sites', 'detail', id], queryFn: () => sitesApi.get(id!), enabled: editing });

  const form = useForm<Form>({
    resolver: zodResolver(schema), mode: 'onChange',
    defaultValues: { name: '', locationLabel: '', description: '', lat: undefined as unknown as number, lng: undefined as unknown as number, radiusMeters: 300, shiftLengthHours: 12, firstShiftStart: '06:00', regularHoursPerShift: 10, reportGraceMinutes: 30, lateToleranceMinutes: 15 },
  });
  const { register, watch, setValue, trigger, getValues, setError, formState: { errors } } = form;

  useEffect(() => {
    const s = existing.data;
    if (!s) return;
    form.reset({ name: s.name, locationLabel: s.locationLabel, description: s.description, lat: s.geofence.lat, lng: s.geofence.lng, radiusMeters: s.geofence.radiusMeters, ...s.shift });
  }, [existing.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const v = watch();
  const groups = useMemo(() => Array.from({ length: shiftsPerDay({ shiftLengthHours: Number.isFinite(v.shiftLengthHours) ? v.shiftLengthHours : 12 }) }, (_, i) => String.fromCharCode(65 + i)), [v.shiftLengthHours]);
  const geo = { lat: v.lat, lng: v.lng, radiusMeters: v.radiusMeters };
  const geoValid = Number.isFinite(v.lat) && Number.isFinite(v.lng);

  const go = async (to: number) => {
    if (to > step) { const ok = await trigger(STEP_FIELDS.slice(0, to).flat() as (keyof Form)[]); if (!ok) { toast.error('Fix the highlighted fields before continuing.'); return; } if (step >= 1 && !geoValid) return; }
    setStep(to);
  };

  const save = async () => {
    setFormError(null);
    if (!(await trigger())) { toast.error('Some fields are invalid. Go back and fix them.'); return; }
    const d = getValues();
    const base = {
      name: d.name, locationLabel: d.locationLabel, description: d.description, geofence: { lat: d.lat, lng: d.lng, radiusMeters: d.radiusMeters },
      shift: { shiftLengthHours: d.shiftLengthHours, firstShiftStart: d.firstShiftStart, regularHoursPerShift: d.regularHoursPerShift, reportGraceMinutes: d.reportGraceMinutes, lateToleranceMinutes: d.lateToleranceMinutes },
    };
    setSaving(true);
    try {
      const saved = editing ? await sitesApi.update(id!, base) : await sitesApi.create({ ...base, workers: picks } as SiteCreateInput);
      await Promise.all(['sites', 'overview', 'audit', 'workers', 'reports'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast.success(editing ? `Site "${saved.name}" updated.` : `Site "${saved.name}" created and activated.`);
      nav(`/sites/${saved.id}`);
    } catch (e) {
      const fe = fieldErrors(e);
      if (fe.name) { setError('name', { message: fe.name }); setStep(0); }
      if (fe.geofence) { setStep(1); }
      setFormError(e instanceof Error ? e.message + (Object.values(fe).length ? ' ' + Object.values(fe).join(' ') : '') : 'Could not save the site.');
    } finally { setSaving(false); }
  };

  if (editing && existing.isLoading) return <Spinner label="Loading site" />;
  if (editing && existing.error) return <ErrorState error={existing.error} onRetry={() => existing.refetch()} />;

  return (
    <>
      <PageHeader title={editing ? `Edit ${existing.data?.name ?? 'site'}` : 'Add New Site'} back={{ to: editing ? `/sites/${id}` : '/sites', label: editing ? 'Back to site' : 'Back to sites' }}
        subtitle={editing ? 'Changes to the geofence, shift rules or details are written to the audit log with previous and new values.' : 'Five steps: details, location, workers, shift rules, review.'} />
      <ol className="mb-5 flex flex-wrap gap-2" aria-label="Progress">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button onClick={() => go(i)} aria-current={i === step ? 'step' : undefined} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${i === step ? 'border-brand bg-brand-soft text-brand' : i < step ? 'text-ok' : 'text-ink-soft'}`}>
              <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${i < step ? 'bg-ok text-white' : 'bg-canvas'}`}>{i < step ? <Check className="h-3 w-3" /> : i + 1}</span>{label}
            </button>
          </li>
        ))}
      </ol>

      <Card>
        {step === 0 && (
          <div className="grid max-w-2xl gap-4">
            <TextField label="Site name" required error={errors.name?.message} {...register('name')} />
            <TextField label="Location label" required hint="Area, governorate, nearest town." error={errors.locationLabel?.message} {...register('locationLabel')} />
            <TextArea label="Description / additional information" error={errors.description?.message} {...register('description')} />
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
            <div>
              <GeofencePicker value={geo} onChange={(p) => { setValue('lat', p.lat, { shouldValidate: true, shouldDirty: true }); setValue('lng', p.lng, { shouldValidate: true, shouldDirty: true }); }} onLocationLabel={(l) => { if (!getValues('locationLabel')) setValue('locationLabel', l, { shouldValidate: true }); }} />
              {!hasMapsKey() && <div className="mt-3"><Banner tone="warn">The map is unavailable, but you can still enter the coordinates and radius by hand on the right.</Banner></div>}
            </div>
            <div className="space-y-4">
              <TextField label="Latitude" type="number" step="any" required error={errors.lat?.message} {...register('lat', { valueAsNumber: true })} />
              <TextField label="Longitude" type="number" step="any" required error={errors.lng?.message} {...register('lng', { valueAsNumber: true })} />
              <TextField label="Geofence radius (meters)" type="number" min={1} required error={errors.radiusMeters?.message} {...register('radiusMeters', { valueAsNumber: true })} />
              <div>
                <label htmlFor="radius-range" className="label">Adjust radius: {Number.isFinite(v.radiusMeters) ? v.radiusMeters : 0} m</label>
                <input id="radius-range" type="range" min={25} max={3000} step={25} value={Number.isFinite(v.radiusMeters) ? Math.min(3000, Math.max(25, v.radiusMeters)) : 300} onChange={(e) => setValue('radiusMeters', Number(e.target.value), { shouldValidate: true, shouldDirty: true })} className="w-full accent-[rgb(var(--c-brand))]" />
              </div>
              <p className="text-xs text-ink-mute">Click the map to place the centre, drag the marker to fine-tune it, or type exact values. The circle shows the area where check-ins are accepted.</p>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <p className="mb-3 text-sm text-ink-soft">Choose the workers who may check in at this site and put each in a shift group. You can change assignments later from the site page.</p>
            {workers.isLoading ? <Spinner /> : workers.error ? <ErrorState error={workers.error} onRetry={() => workers.refetch()} /> :
              editing ? <Banner tone="info">Worker assignments for an existing site are managed on the site's Workforce tab, so every change is audited individually.</Banner> :
              <WorkerPicker workers={workers.data ?? []} value={picks} onChange={setPicks} groups={groups} />}
          </div>
        )}

        {step === 3 && (
          <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
            <SelectField label="Shift / reporting window length" required error={errors.shiftLengthHours?.message} options={[4, 6, 8, 12, 24].map((n) => ({ value: String(n), label: `${n} hours` }))} {...register('shiftLengthHours', { valueAsNumber: true })} hint="A shift report is due at the end of every window (spec default: 12 h)." />
            <TextField label="First shift starts (site time, HH:mm)" required error={errors.firstShiftStart?.message} {...register('firstShiftStart')} />
            <TextField label="Regular hours per worker per shift" type="number" step="0.5" required error={errors.regularHoursPerShift?.message} {...register('regularHoursPerShift', { valueAsNumber: true })} hint="Verified hours beyond this count as overtime." />
            <TextField label="Report grace period (minutes)" type="number" required error={errors.reportGraceMinutes?.message} {...register('reportGraceMinutes', { valueAsNumber: true })} hint="After this, a missed-report alert is raised." />
            <TextField label="Late tolerance (minutes)" type="number" required error={errors.lateToleranceMinutes?.message} {...register('lateToleranceMinutes', { valueAsNumber: true })} />
            <p className="self-end text-xs text-ink-mute">Shift identifiers are generated automatically, e.g. <span className="num">ABC-20260115-{groups[0]}</span> (site code, local date, shift letter {groups.join('/')}).</p>
          </div>
        )}

        {step === 4 && (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4">
              <KeyValue items={[
                { label: 'Name', value: v.name }, { label: 'Location', value: v.locationLabel }, { label: 'Description', value: v.description || '—' },
                { label: 'Centre', value: <span className="num">{Number.isFinite(v.lat) ? v.lat.toFixed(6) : '—'}, {Number.isFinite(v.lng) ? v.lng.toFixed(6) : '—'}</span> }, { label: 'Geofence radius', value: `${v.radiusMeters} m` },
                { label: 'Shift', value: `${v.shiftLengthHours} h starting ${v.firstShiftStart}` }, { label: 'Regular hours', value: `${v.regularHoursPerShift} h per shift` },
                { label: 'Report grace / late tolerance', value: `${v.reportGraceMinutes} min / ${v.lateToleranceMinutes} min` },
                { label: 'Workers', value: editing ? 'Managed on the site page' : `${picks.length} selected` },
              ]} />
              <FormError message={formError} />
            </div>
            {geoValid && Number.isFinite(v.radiusMeters) && v.radiusMeters > 0 && <MapView height={300} sites={[{ id: 'preview', name: v.name || 'Preview', geofence: { lat: v.lat, lng: v.lng, radiusMeters: v.radiusMeters }, active: true }]} />}
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-between gap-2 border-t pt-4">
          <Button onClick={() => (step === 0 ? nav(-1) : setStep(step - 1))}>{step === 0 ? 'Cancel' : 'Back'}</Button>
          {step < STEPS.length - 1 ? <Button variant="primary" onClick={() => go(step + 1)}>Continue</Button> : <Button variant="primary" loading={saving} onClick={save}>{editing ? 'Save changes' : 'Save and activate site'}</Button>}
        </div>
      </Card>
    </>
  );
}
