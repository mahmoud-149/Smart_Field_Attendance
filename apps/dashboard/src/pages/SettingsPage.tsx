import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Moon, Sun } from 'lucide-react';
import { accountsApi, dashboardApi } from '@/api';
import { Card, KeyValue, PageHeader } from '@/components/ui/Layout';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Fields';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Banner, useConfirm, useToast } from '@/components/ui/Feedback';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { usePrefs } from '@/hooks/useData';
import { fieldErrors, useAction } from '@/hooks/useMutationToast';
import { config, hasMapsKey, isMockMode } from '@/config';
import { http } from '@/api/client';
import { loadDb } from '@/services/mock/db';
import { useQueryClient } from '@tanstack/react-query';

export default function SettingsPage() {
  const { user } = useAuth();
  const { theme, set } = useTheme();
  const confirm = useConfirm();
  const toast = useToast();
  const qc = useQueryClient();
  const prefs = usePrefs();
  const [pw, setPw] = useState({ current: '', next: '', again: '' });
  const [pwErr, setPwErr] = useState<Record<string, string>>({});
  const [ping, setPing] = useState<string | null>(null);
  const updatePrefs = useAction(dashboardApi.updatePreferences, { success: 'Preferences saved.', invalidate: ['prefs', 'live'] });
  const reset = useAction(dashboardApi.resetDemoData, { success: 'Demo data reset to the original seed.', invalidate: [], onSuccess: () => qc.invalidateQueries() });
  const changePw = useAction(accountsApi.changeOwnPassword, { success: 'Password changed.', invalidate: ['audit'], silentError: true, onSuccess: () => { setPw({ current: '', next: '', again: '' }); setPwErr({}); } });
  const submitPw = async () => {
    setPwErr({});
    if (pw.next !== pw.again) { setPwErr({ again: 'The new passwords do not match.' }); return; }
    try { await changePw.mutateAsync(pw.current, pw.next); } catch (e) { setPwErr({ ...fieldErrors(e), _: e instanceof Error ? e.message : 'Failed.' }); }
  };
  const onReset = async () => { if (await confirm({ title: 'Reset all demo data?', danger: true, confirmLabel: 'Reset demo data', message: 'Every change you made (sites, workers, reports, sessions, alerts, reviews, audit entries) is discarded and the original seed data is restored, re-dated to now. Your session stays active.' })) reset.mutate(); };
  const testApi = async () => {
    setPing('Checking…');
    try { const r = await http.get('/auth/me', { validateStatus: () => true }); setPing(r.status < 500 ? `Reachable (HTTP ${r.status}).` : `Server error (HTTP ${r.status}).`); } catch (e) { setPing(e instanceof Error ? e.message : 'Unreachable.'); }
  };
  const p = prefs.data;
  const dbInfo = isMockMode() ? loadDb().meta : null;
  return (
    <>
      <PageHeader title="Settings" subtitle="Profile, appearance, preferences and environment status." />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Profile"><KeyValue items={[{ label: 'Name', value: user?.fullName }, { label: 'Email', value: user?.email }, { label: 'Role', value: <StatusBadge value={user?.role ?? ''} label={user?.role === 'ADMIN' ? 'Admin' : 'Site Leader'} /> }, { label: 'User ID', value: <span className="num">{user?.id}</span> }]} />
          <form className="mt-5 grid gap-3 border-t pt-4" onSubmit={(e) => { e.preventDefault(); submitPw(); }} noValidate>
            <h3 className="text-sm font-semibold">Change password</h3>
            <TextField label="Current password" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} error={pwErr.current} />
            <TextField label="New password" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} error={pwErr.password} hint="At least 8 characters with a letter and a number." />
            <TextField label="Repeat new password" type="password" autoComplete="new-password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} error={pwErr.again} />
            {pwErr._ && !pwErr.current && !pwErr.password && !pwErr.again && <p role="alert" className="text-sm text-bad">{pwErr._}</p>}
            <div><Button type="submit" variant="primary" loading={changePw.isPending} disabled={!pw.current || !pw.next}>Change password</Button></div>
          </form>
        </Card>
        <div className="space-y-4">
          <Card title="Appearance">
            <div className="flex gap-2" role="radiogroup" aria-label="Theme">
              {(['light', 'dark'] as const).map((t) => <button key={t} role="radio" aria-checked={theme === t} onClick={() => set(t)} className={`flex flex-1 items-center justify-center gap-2 rounded-md border px-3 py-2.5 text-sm font-medium ${theme === t ? 'border-brand bg-brand-soft text-brand' : ''}`}>{t === 'light' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{t === 'light' ? 'Light' : 'Dark'}</button>)}
            </div>
          </Card>
          <Card title="Application preferences">
            <SelectField label="Rows per page in tables" value={String(p?.pageSize ?? 10)} onChange={(e) => updatePrefs.mutate({ pageSize: Number(e.target.value) })} options={[5, 10, 20, 50].map((n) => ({ value: String(n), label: String(n) }))} />
          </Card>
        </div>
        {isMockMode() && (
          <Card title="Simulation controls" actions={<Badge tone="ochre">DEMO / SIMULATED</Badge>}>
            <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--c-brand))]" checked={!!p?.simulation.enabled} onChange={(e) => updatePrefs.mutate({ simulation: { enabled: e.target.checked, intervalSec: p?.simulation.intervalSec ?? 6 } })} />Move active vehicles on Live Operations automatically</label>
            <div className="mt-4 max-w-xs"><SelectField label="Update interval" value={String(p?.simulation.intervalSec ?? 6)} onChange={(e) => updatePrefs.mutate({ simulation: { enabled: !!p?.simulation.enabled, intervalSec: Number(e.target.value) } })} options={[3, 6, 10, 30].map((n) => ({ value: String(n), label: `${n} seconds` }))} /></div>
            <p className="mt-3 text-xs text-ink-mute">The simulation only exists in mock mode and is never run when VITE_DATA_MODE=api. Simulated positions are labelled wherever they appear.</p>
          </Card>
        )}
        <Card title="API configuration status">
          <KeyValue items={[
            { label: 'Data mode', value: <Badge tone={isMockMode() ? 'ochre' : 'ok'}>{config.dataMode}</Badge> }, { label: 'API base URL', value: <span className="num text-xs">{config.apiBaseUrl}</span> },
            { label: 'Google Maps key', value: hasMapsKey() ? <Badge tone="ok">Configured</Badge> : <Badge tone="warn">Missing</Badge> }, { label: 'Backend integration', value: isMockMode() ? 'Not connected (mock mode)' : 'Enabled' },
          ]} />
          <div className="mt-3 flex items-center gap-3"><Button size="sm" onClick={testApi}>Test API connection</Button>{ping && <span className="text-xs text-ink-soft">{ping}</span>}</div>
          {isMockMode() && <p className="mt-2 text-xs text-ink-mute">In mock mode the dashboard doees not call the backend, so a test here only shows whether something answers at the configured URL.</p>}
        </Card>
        {isMockMode() && (
          <Card title="Demo data">
            <KeyValue items={[{ label: 'Seeded at', value: dbInfo ? new Date(dbInfo.seededAt).toLocaleString() : '—' }, { label: 'Storage', value: 'Browser localStorage (this browser only)' }]} />
            <div className="mt-4 flex flex-wrap gap-2"><Button variant="danger" loading={reset.isPending} onClick={onReset}>Reset demo data</Button><Button onClick={() => toast.info('Use Administration → Reset demo credentials to restore demo passwords.')}>Where are demo credentials?</Button></div>
          </Card>
        )}
        <Card title="Application information"><KeyValue items={[{ label: 'Name', value: config.appName }, { label: 'Version', value: config.version }, { label: 'Scope', value: 'Module D: Administrative Dashboard' }, { label: 'Site time zone', value: `UTC+${config.siteTzOffsetMinutes / 60} (fixed)` }]} />
          {isMockMode() && <div className="mt-3"><Banner tone="warn">Mock mode: authentication and data are simulated in the browser for demonstration. Not production-grade.</Banner></div>}</Card>
      </div>
    </>
  );
}
