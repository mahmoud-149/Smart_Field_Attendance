import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { vehiclesApi } from '@/api';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Fields';
import { useAllSites } from '@/hooks/useData';
import { useAction } from '@/hooks/useMutationToast';
import { ApiError } from '@/types/models';
import type { VehicleRow } from '@/types/api';

const yr = new Date().getFullYear();
const schema = z.object({
  plateNumber: z.string().trim().min(4, 'Enter the plate number.'), vehicleType: z.string().trim().min(2, 'Vehicle type is required.'), make: z.string().trim().min(2, 'Make is required.'), model: z.string().trim().min(1, 'Model is required.'),
  year: z.number({ invalid_type_error: 'Enter the model year.' }).int().min(1990, 'Year must be 1990 or later.').max(yr + 1, `Year cannot be after ${yr + 1}.`),
  odometerKm: z.number({ invalid_type_error: 'Enter the odometer reading.' }).min(0, 'Cannot be negative.'),
  fuelLevel: z.enum(['EMPTY', 'QUARTER', 'HALF', 'THREE_QUARTERS', 'FULL']), currentSiteId: z.string(),
});
type Form = z.infer<typeof schema>;
const empty: Form = { plateNumber: '', vehicleType: 'Pickup', make: '', model: '', year: yr, odometerKm: 0, fuelLevel: 'FULL', currentSiteId: '' };

export function VehicleFormModal({ open, onClose, vehicle }: { open: boolean; onClose: () => void; vehicle?: VehicleRow }) {
  const sites = useAllSites();
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: empty });
  useEffect(() => { if (open) reset(vehicle ? { plateNumber: vehicle.plateNumber, vehicleType: vehicle.vehicleType, make: vehicle.make, model: vehicle.model, year: vehicle.year, odometerKm: vehicle.odometerKm, fuelLevel: vehicle.fuelLevel, currentSiteId: vehicle.currentSiteId ?? '' } : empty); }, [open, vehicle, reset]);
  const save = useAction((d: Form) => { const body = { ...d, currentSiteId: d.currentSiteId || null }; return vehicle ? vehiclesApi.update(vehicle.id, body) : vehiclesApi.create(body); }, { success: (v) => (vehicle ? `${v.plateNumber} updated.` : `${v.plateNumber} added as ${v.id}.`), invalidate: ['vehicles', 'audit'], onSuccess: onClose, silentError: true });
  const submit = handleSubmit(async (d) => {
    try { await save.mutateAsync(d); } catch (e) {
      if (e instanceof ApiError && e.details && typeof e.details === 'object') for (const [k, m] of Object.entries(e.details as Record<string, string>)) setError(k as keyof Form, { message: m });
      else setError('root', { message: e instanceof Error ? e.message : 'Could not save.' });
    }
  });
  return (
    <Modal open={open} onClose={onClose} title={vehicle ? `Edit ${vehicle.plateNumber}` : 'Add vehicle'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={submit}>{vehicle ? 'Save changes' : 'Add vehicle'}</Button></>}>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <TextField label="Plate number" required error={errors.plateNumber?.message} {...register('plateNumber')} />
        <TextField label="Vehicle type" required error={errors.vehicleType?.message} {...register('vehicleType')} />
        <TextField label="Make" required error={errors.make?.message} {...register('make')} />
        <TextField label="Model" required error={errors.model?.message} {...register('model')} />
        <TextField label="Year" type="number" required error={errors.year?.message} {...register('year', { valueAsNumber: true })} />
        <TextField label="Odometer (km)" type="number" step="any" required error={errors.odometerKm?.message} {...register('odometerKm', { valueAsNumber: true })} />
        <SelectField label="Fuel level" options={[{ value: 'EMPTY', label: 'Empty' }, { value: 'QUARTER', label: '¼' }, { value: 'HALF', label: '½' }, { value: 'THREE_QUARTERS', label: '¾' }, { value: 'FULL', label: 'Full' }]} {...register('fuelLevel')} />
        <SelectField label="Current site" placeholder="Not assigned" options={(sites.data ?? []).map((s) => ({ value: s.id, label: s.name }))} {...register('currentSiteId')} />
        {errors.root?.message && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad sm:col-span-2">{errors.root.message}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
