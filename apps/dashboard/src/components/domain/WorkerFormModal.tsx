import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { workersApi } from '@/api';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Fields';
import { useAction } from '@/hooks/useMutationToast';
import { ApiError } from '@/types/models';
import type { WorkerRow } from '@/types/api';

export const DEPARTMENTS = ['Drilling', 'Mud & Fluids', 'Maintenance', 'HSE', 'Logistics', 'Survey', 'Management'];
const schema = z.object({
  fullName: z.string().trim().min(3, 'Enter the full name.'),
  employeeNumber: z.string().trim().min(1, 'Employee number is required.'),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{6,}$/, 'Enter a valid phone number, e.g. +20 100 123 4567.'),
  email: z.string().trim().email('Enter a valid email address.'),
  jobTitle: z.string().trim().min(2, 'Job title is required.'),
  department: z.string().min(1, 'Choose a department.'),
});
type Form = z.infer<typeof schema>;

export function WorkerFormModal({ open, onClose, worker }: { open: boolean; onClose: () => void; worker?: WorkerRow }) {
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { fullName: '', employeeNumber: '', phone: '', email: '', jobTitle: '', department: '' } });
  useEffect(() => {
    if (open) reset(worker ? { fullName: worker.fullName, employeeNumber: worker.employeeNumber, phone: worker.phone, email: worker.email, jobTitle: worker.jobTitle, department: worker.department } : { fullName: '', employeeNumber: '', phone: '', email: '', jobTitle: '', department: '' });
  }, [open, worker, reset]);
  const save = useAction((d: Form) => (worker ? workersApi.update(worker.id, d) : workersApi.create(d)), {
    success: (w) => (worker ? `${w.fullName} updated.` : `${w.fullName} registered as ${w.id}.`), invalidate: ['workers', 'audit', 'sites'], onSuccess: onClose, silentError: true,
  });
  const submit = handleSubmit(async (d) => {
    try { await save.mutateAsync(d); } catch (e) {
      if (e instanceof ApiError && e.details && typeof e.details === 'object') for (const [k, m] of Object.entries(e.details as Record<string, string>)) setError(k as keyof Form, { message: m });
      else setError('root', { message: e instanceof Error ? e.message : 'Could not save.' });
    }
  });
  return (
    <Modal open={open} onClose={onClose} title={worker ? `Edit ${worker.fullName}` : 'Add worker'} description="Face enrollment is completed by the worker in the mobile app. The dashboard only shows its status."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={submit}>{worker ? 'Save changes' : 'Add worker'}</Button></>}>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <TextField className="sm:col-span-2" label="Full name" required error={errors.fullName?.message} {...register('fullName')} />
        <TextField label="Employee number" required error={errors.employeeNumber?.message} {...register('employeeNumber')} />
        <TextField label="Phone" required error={errors.phone?.message} {...register('phone')} />
        <TextField className="sm:col-span-2" label="Email" type="email" required error={errors.email?.message} {...register('email')} />
        <TextField label="Job title" required error={errors.jobTitle?.message} {...register('jobTitle')} hint="Titles containing “Driver” can claim vehicles." />
        <SelectField label="Department" required placeholder="Choose…" options={DEPARTMENTS.map((d) => ({ value: d, label: d }))} error={errors.department?.message} {...register('department')} />
        {errors.root?.message && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad sm:col-span-2">{errors.root.message}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
