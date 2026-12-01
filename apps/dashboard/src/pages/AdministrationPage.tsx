import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { accountsApi } from '@/api';
import { Card, PageHeader } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { DataTable } from '@/components/ui/DataTable';
import { SelectField, TextField } from '@/components/ui/Fields';
import { Banner, useConfirm } from '@/components/ui/Feedback';
import { StatusBadge } from '@/components/ui/Badge';
import { fieldErrors, useAction } from '@/hooks/useMutationToast';
import { useAuth } from '@/hooks/useAuth';
import { isMockMode } from '@/config';
import { formatDateTime } from '@/utils/time';
import type { AccountRow } from '@/types/api';

export default function AdministrationPage() {
  const { user } = useAuth();
  const confirm = useConfirm();
  const [edit, setEdit] = useState<AccountRow | 'new' | null>(null);
  const q = useQuery({ queryKey: ['accounts'], queryFn: () => accountsApi.list() });
  const toggle = useAction(accountsApi.setActive, { success: (a) => `${a.fullName} ${a.isActive ? 'activated' : 'deactivated'}.`, invalidate: ['accounts', 'audit'] });
  const reset = useAction(accountsApi.resetDemoCredentials, { success: (r) => `Demo credentials restored for ${r.reset} accounts.`, invalidate: ['accounts', 'audit'] });
  const onToggle = async (a: AccountRow) => {
    if (await confirm({ title: a.isActive ? `Deactivate ${a.fullName}?` : `Activate ${a.fullName}?`, danger: a.isActive, confirmLabel: a.isActive ? 'Deactivate' : 'Activate', message: a.isActive ? 'They will no longer be able to sign in. The change is audited.' : 'They will be able to sign in again.' })) toggle.mutate(a.id, !a.isActive);
  };
  const onReset = async () => { if (await confirm({ title: 'Reset demo credentials?', confirmLabel: 'Reset', message: 'Restores the four seeded accounts to their documented demo passwords and reactivates them. Custom accounts are untouched.' })) reset.mutate(); };
  return (
    <>
      <PageHeader title="Administration" subtitle="Dashboard accounts. Admins and Site Leaders currently have identical, full access." actions={<>{isMockMode() && <Button onClick={onReset}>Reset demo credentials</Button>}<Button variant="primary" onClick={() => setEdit('new')}><Plus className="h-4 w-4" aria-hidden />Add account</Button></>} />
      <div className="mb-4"><Banner tone="info">Roles are displayed for identification only. In api mode the backend must enforce authentication and authorization; hiding UI is not security.</Banner></div>
      <Card pad={false}>
        <DataTable caption="Dashboard accounts" rows={q.data} loading={q.isLoading} error={q.error} onRetry={() => q.refetch()} rowKey={(a) => a.id} empty={{ title: 'No accounts' }}
          columns={[
            { key: 'n', header: 'Name', render: (a) => <span className="font-medium">{a.fullName}{a.userId === user?.id && <span className="ml-2 text-xs text-ink-mute">(you)</span>}</span> }, { key: 'e', header: 'Email', render: (a) => a.email },
            { key: 'r', header: 'Role', render: (a) => <StatusBadge value={a.role} label={a.role === 'ADMIN' ? 'Admin' : 'Site Leader'} /> }, { key: 's', header: 'Status', render: (a) => <StatusBadge value={a.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
            { key: 'l', header: 'Last sign-in', hideBelow: 'md', render: (a) => formatDateTime(a.lastLoginAt) }, { key: 'c', header: 'Created', hideBelow: 'lg', render: (a) => formatDateTime(a.createdAt) },
            { key: 'a', header: 'Actions', render: (a) => <span className="flex gap-1"><Button size="sm" onClick={() => setEdit(a)}>Edit</Button><Button size="sm" variant={a.isActive ? 'danger' : 'primary'} onClick={() => onToggle(a)}>{a.isActive ? 'Deactivate' : 'Activate'}</Button></span> },
          ]} />
      </Card>
      <AccountModal target={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function AccountModal({ target, onClose }: { target: AccountRow | 'new' | null; onClose: () => void }) {
  const isNew = target === 'new';
  const acc = target && target !== 'new' ? target : null;
  const [v, setV] = useState({ fullName: '', email: '', role: 'SITE_LEADER', password: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { if (target) { setErr({}); setV(acc ? { fullName: acc.fullName, email: acc.email, role: acc.role, password: '' } : { fullName: '', email: '', role: 'SITE_LEADER', password: '' }); } }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useAction((d: typeof v) => (acc ? accountsApi.update(acc.id, { ...d, role: d.role as 'ADMIN' | 'SITE_LEADER', password: d.password || undefined }) : accountsApi.create({ ...d, role: d.role as 'ADMIN' | 'SITE_LEADER' })), { success: (a) => (acc ? `${a.fullName} updated.` : `Account created for ${a.fullName}.`), invalidate: ['accounts', 'audit'], silentError: true, onSuccess: onClose });
  const submit = async () => { setErr({}); try { await save.mutateAsync(v); } catch (e) { setErr({ ...fieldErrors(e), _: e instanceof Error ? e.message : 'Failed.' }); } };
  return (
    <Modal open={!!target} onClose={onClose} title={isNew ? 'Add account' : `Edit ${acc?.fullName ?? ''}`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={save.isPending} onClick={submit}>{isNew ? 'Create account' : 'Save changes'}</Button></>}>
      <div className="grid gap-4">
        <TextField label="Full name" required value={v.fullName} onChange={(e) => setV({ ...v, fullName: e.target.value })} error={err.fullName} />
        <TextField label="Email" type="email" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} error={err.email} />
        <SelectField label="Role" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} options={[{ value: 'ADMIN', label: 'Admin' }, { value: 'SITE_LEADER', label: 'Site Leader' }]} error={err.role} hint="Both roles currently have full access." />
        <TextField label={isNew ? 'Password' : 'New password (leave empty to keep)'} type="password" autoComplete="new-password" required={isNew} value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} error={err.password} hint="At least 8 characters with a letter and a number." />
        {err._ && !err.fullName && !err.email && !err.password && !err.role && <p role="alert" className="text-sm text-bad">{err._}</p>}
      </div>
    </Modal>
  );
}
