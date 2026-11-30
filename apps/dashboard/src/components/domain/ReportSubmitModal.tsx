import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Trash2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { reportsApi } from '@/api';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { SelectField, TextArea, TextField } from '@/components/ui/Fields';
import { Banner, Spinner } from '@/components/ui/Feedback';
import { useAction } from '@/hooks/useMutationToast';
import { ApiError } from '@/types/models';
import { formatDateTime } from '@/utils/time';

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const schema = z.object({
  workCompleted: z.string().trim().min(10, 'Describe the work completed (at least 10 characters).'),
  label: z.string().trim().min(2, 'Enter a label, e.g. Drilled depth.'),
  value: z.number({ invalid_type_error: 'Enter a number.', required_error: 'Enter a number.' }).min(0, 'Cannot be negative.'),
  unit: z.string().trim().min(1, 'Unit required.'),
  equipment: z.array(z.object({ name: z.string().trim().min(1, 'Name required.'), condition: z.enum(['OPERATIONAL', 'DEGRADED', 'FAILED']), note: z.string() })).min(1, 'Add at least one equipment row.'),
  incidents: z.string(), hseEvents: z.string(), delays: z.string(), delayCauses: z.string(),
}).superRefine((v, ctx) => {
  v.equipment.forEach((e, i) => { if (e.condition !== 'OPERATIONAL' && !e.note.trim()) ctx.addIssue({ code: 'custom', path: ['equipment', i, 'note'], message: 'Explain why it is not operational.' }); });
  if (lines(v.delays).length && !lines(v.delayCauses).length) ctx.addIssue({ code: 'custom', path: ['delayCauses'], message: 'Record the cause of the delay.' });
});
type Form = z.infer<typeof schema>;

/** Demo submission form. The report is stamped as submitted from the dashboard demo, never as a real mobile submission. */
export function ReportSubmitModal({ windowId, onClose, onDone }: { windowId: string | null; onClose: () => void; onDone?: (id: string) => void }) {
  const draft = useQuery({ queryKey: ['reports', 'draft', windowId], queryFn: () => reportsApi.draft(windowId!), enabled: !!windowId });
  const [files, setFiles] = useState<{ kind: 'PHOTO' | 'VOICE_NOTE'; fileName: string }[]>([]);
  const { register, control, handleSubmit, reset, setError, formState: { errors } } = useForm<Form>({ resolver: zodResolver(schema) });
  const eq = useFieldArray({ control, name: 'equipment' });
  useEffect(() => {
    if (!draft.data) return;
    reset({ workCompleted: '', label: 'Drilled depth', value: draft.data.lastDepth ?? 0, unit: 'm', equipment: draft.data.suggestedEquipment, incidents: '', hseEvents: '', delays: '', delayCauses: '' });
    setFiles([]);
  }, [draft.data, reset]);
  const submit = useAction(reportsApi.submit, { success: (r) => `Report ${r.shiftIdentifier} submitted (demo).`, invalidate: ['reports', 'audit', 'sites'], silentError: true, onSuccess: (r) => { onClose(); onDone?.(r.id); } });
  const go = handleSubmit(async (v) => {
    try {
      await submit.mutateAsync({ windowId: windowId!, workCompleted: v.workCompleted, progress: { label: v.label, value: v.value, unit: v.unit }, equipment: v.equipment, incidents: lines(v.incidents), hseEvents: lines(v.hseEvents), delays: lines(v.delays), delayCauses: lines(v.delayCauses), attachments: files });
    } catch (e) {
      if (e instanceof ApiError && e.details && typeof e.details === 'object') for (const [k, m] of Object.entries(e.details as Record<string, string>)) setError((k === 'progress' ? 'value' : k) as keyof Form, { message: m });
      setError('root', { message: e instanceof Error ? e.message : 'Could not submit.' });
    }
  });
  const w = draft.data?.window;
  return (
    <Modal open={!!windowId} onClose={onClose} width="max-w-3xl" title="Submit shift report" description={w ? `${w.shiftIdentifier} · ${w.siteName} · ${formatDateTime(w.windowStart)} → ${formatDateTime(w.windowEnd)}` : undefined}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={submit.isPending} onClick={go} disabled={!draft.data}>Submit report</Button></>}>
      {draft.isLoading || !draft.data ? <Spinner /> : (
        <form onSubmit={go} noValidate className="space-y-4">
          <Banner tone="info" title="Demo submission">This report will be marked “Demo (dashboard)”. It is not sent from a real mobile device. Manpower is calculated from verified attendance, not typed in.</Banner>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-md border bg-canvas p-3"><div className="text-xs text-ink-mute">Manpower on site (derived)</div><div className="num text-xl font-semibold">{draft.data.manpowerOnSite}</div></div>
            <div className="rounded-md border bg-canvas p-3"><div className="text-xs text-ink-mute">Shift identifier (generated)</div><div className="num text-sm font-semibold">{w!.shiftIdentifier}</div></div>
            <div className="rounded-md border bg-canvas p-3"><div className="text-xs text-ink-mute">Previous depth</div><div className="num text-xl font-semibold">{draft.data.lastDepth ?? '—'}</div></div>
          </div>
          <TextArea label="Work completed" required rows={4} error={errors.workCompleted?.message} {...register('workCompleted')} />
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField label="Progress metric" required error={errors.label?.message} {...register('label')} />
            <TextField label="Value" type="number" step="any" required error={errors.value?.message} {...register('value', { valueAsNumber: true })} />
            <TextField label="Unit" required error={errors.unit?.message} {...register('unit')} />
          </div>
          <fieldset className="space-y-2"><legend className="label">Equipment status</legend>
            {eq.fields.map((f, i) => (
              <div key={f.id} className="grid gap-2 sm:grid-cols-[1.2fr_1fr_1.6fr_auto]">
                <TextField label="Equipment" aria-label={`Equipment ${i + 1} name`} error={errors.equipment?.[i]?.name?.message} {...register(`equipment.${i}.name`)} />
                <SelectField label="Condition" options={[{ value: 'OPERATIONAL', label: 'Operational' }, { value: 'DEGRADED', label: 'Degraded' }, { value: 'FAILED', label: 'Failed' }]} {...register(`equipment.${i}.condition`)} />
                <TextField label="Note" error={errors.equipment?.[i]?.note?.message} {...register(`equipment.${i}.note`)} />
                <Button className="self-end" aria-label={`Remove equipment ${i + 1}`} onClick={() => eq.remove(i)} disabled={eq.fields.length === 1}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            {errors.equipment?.message && <p role="alert" className="text-xs text-bad">{errors.equipment.message}</p>}
            <Button size="sm" onClick={() => eq.append({ name: '', condition: 'OPERATIONAL', note: '' })}><Plus className="h-4 w-4" />Add equipment</Button>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextArea label="Incidents (one per line)" {...register('incidents')} /><TextArea label="HSE events (one per line)" {...register('hseEvents')} />
            <TextArea label="Delays (one per line)" {...register('delays')} /><TextArea label="Delay causes (one per line)" error={errors.delayCauses?.message} {...register('delayCauses')} />
          </div>
          <div>
            <label htmlFor="rep-files" className="label">Photographs and voice notes (optional)</label>
            <input id="rep-files" type="file" multiple accept="image/*,audio/*" className="input" onChange={(e) => setFiles(Array.from(e.target.files ?? []).map((f) => ({ kind: f.type.startsWith('audio') ? 'VOICE_NOTE' as const : 'PHOTO' as const, fileName: f.name })))} />
            <p className="mt-1 text-xs text-ink-mute">Demo mode records file names only. The binary files are not stored; the real backend would upload them to object storage.</p>
            {files.length > 0 && <p className="mt-1 text-xs text-ink-soft">{files.length} attachment(s): {files.map((f) => f.fileName).join(', ')}</p>}
          </div>
          {errors.root?.message && <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{errors.root.message}</p>}
          <button type="submit" className="hidden" />
        </form>
      )}
    </Modal>
  );
}
