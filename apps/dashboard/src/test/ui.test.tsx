import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '@/App';
import { dropMemoryCache, loadDb } from '@/services/mock/db';
import { sitesApi, authApi, auditApi } from '@/api';

function renderApp(path = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>);
}
async function login(email = 'admin@sfa.demo', password = 'Admin@12345') {
  const u = userEvent.setup();
  await u.type(await screen.findByLabelText(/email/i), email);
  await u.type(screen.getByLabelText(/password/i), password);
  await u.click(screen.getByRole('button', { name: /^sign in$/i }));
  return u;
}

beforeEach(() => { dropMemoryCache(); loadDb(); });

describe('Workflow 1 (UI): login, session, logout, protected routes', () => {
  it('redirects unauthenticated visitors from every protected route to the login page', async () => {
    for (const p of ['/overview', '/sites', '/attendance', '/settings', '/fleet/VEH-01']) {
      const { unmount } = renderApp(p);
      expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: /main navigation/i })).not.toBeInTheDocument();
      unmount();
    }
  });
  it('validates the login form and rejects wrong credentials', async () => {
    renderApp('/login');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: /^sign in$/i }));
    expect(await screen.findByText(/enter your email/i)).toBeInTheDocument();
    await u.type(screen.getByLabelText(/email/i), 'admin@sfa.demo');
    await u.type(screen.getByLabelText(/password/i), 'wrong-password');
    await u.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/incorrect/i);
  });
  it('signs in, survives a reload, then signs out and is locked out again', async () => {
    const first = renderApp('/');
    const u = await login();
    expect(await screen.findByRole('heading', { name: /^overview$/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link').filter((a) => a.closest('nav[aria-label="Main navigation"]'))).toHaveLength(13);
    first.unmount();
    // "refresh": brand-new React tree, session restored from storage
    renderApp('/overview');
    expect(await screen.findByRole('heading', { name: /^overview$/i })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /sign out/i }));
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(authApi.hasStoredSession()).toBe(false);
  });
  it('lets a Site Leader in with the same full navigation', async () => {
    renderApp('/');
    await login('hossam.leader@sfa.demo', 'Leader@12345');
    expect(await screen.findByRole('heading', { name: /^overview$/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link').filter((a) => a.closest('nav[aria-label="Main navigation"]'))).toHaveLength(13);
  });
});

describe('Every page renders with seeded data (smoke test)', () => {
  const routes: [string, RegExp][] = [
    ['/overview', /^overview$/i], ['/live', /^live operations$/i], ['/sites', /^sites & geofences$/i], ['/sites/new', /^add new site$/i], ['/sites/SITE-01', /north drilling site/i], ['/sites/SITE-01/edit', /^edit north drilling site/i],
    ['/workforce', /^workforce$/i], ['/workforce/W-001', /ahmed fathy/i], ['/attendance', /^attendance$/i], ['/shift-reports', /^shift reports$/i], ['/shift-reports?tab=windows', /^shift reports$/i], ['/shift-reports?tab=archive', /^shift reports$/i],
    ['/shift-reports/RPT-0001', /shift report/i], ['/fleet', /^fleet management$/i], ['/fleet/VEH-01', /lgn 4821/i], ['/trips', /^trips & inspections$/i], ['/maintenance', /^maintenance$/i],
    ['/flagged-events', /^flagged events$/i], ['/audit-logs', /^audit logs$/i], ['/administration', /^administration$/i], ['/settings', /^settings$/i],
  ];
  for (const [path, heading] of routes) {
    it(`renders ${path}`, async () => {
      await authApi.login({ email: 'admin@sfa.demo', password: 'Admin@12345' });
      renderApp(path);
      expect(await screen.findByRole('heading', { level: 1, name: heading }, { timeout: 5000 })).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByText(/could not load this data/i)).not.toBeInTheDocument(), { timeout: 3000 });
    });
  }
});

describe('Overview shows computed figures', () => {
  it('displays all ten summary cards', async () => {
    await authApi.login({ email: 'admin@sfa.demo', password: 'Admin@12345' });
    renderApp('/overview');
    await screen.findByRole('heading', { name: /^overview$/i });
    for (const label of ['Total Workers', 'Active Workers', 'Present Today', 'Absent Today', 'Active Sites', 'Active Vehicles', 'Vehicles In Use', 'Pending Shift Reports', 'Open Maintenance Alerts', 'Flagged Events']) {
      expect(await within(screen.getByRole('main')).findByText(label)).toBeInTheDocument();
    }
    expect(within(screen.getByRole('main')).getByText('Total Workers').nextSibling).toHaveTextContent('30');
  });
});

describe('Workflow 2 (UI): create a site with the wizard (no Maps key)', () => {
  it('shows the configuration state instead of a fake map, and still lets the admin enter coordinates', async () => {
    await authApi.login({ email: 'admin@sfa.demo', password: 'Admin@12345' });
    renderApp('/sites/new');
    const u = userEvent.setup();
    await screen.findByRole('heading', { name: /add new site/i });
    // step 1 validation
    await u.click(screen.getByRole('button', { name: /^continue$/i }));
    expect(await screen.findAllByText(/at least 3 characters/i)).not.toHaveLength(0);
    await u.type(screen.getByLabelText(/site name/i), 'East Gas Appraisal');
    await u.type(screen.getByLabelText(/location label/i), 'Ras Sudr, South Sinai');
    await u.click(screen.getByRole('button', { name: /^continue$/i }));
    // step 2: maps notice, manual coordinates
    expect(await screen.findByTestId('maps-notice')).toHaveTextContent(/not configured/i);
    await u.click(screen.getByRole('button', { name: /^continue$/i }));
    expect(await screen.findAllByText(/enter a latitude|enter a longitude/i)).not.toHaveLength(0);
    await u.type(screen.getByLabelText(/^latitude/i), '95');
    await u.type(screen.getByLabelText(/^longitude/i), '32.7131');
    expect(await screen.findByText(/latitude must be between -90 and 90/i)).toBeInTheDocument();
    await u.clear(screen.getByLabelText(/^latitude/i));
    await u.type(screen.getByLabelText(/^latitude/i), '29.5877');
    const radius = screen.getByLabelText(/geofence radius \(meters\)/i);
    await u.clear(radius); await u.type(radius, '500');
    await u.click(screen.getByRole('button', { name: /^continue$/i }));
    // step 3 workers
    const first = (await screen.findAllByRole('checkbox'))[0];
    await u.click(first);
    await u.click(screen.getByRole('button', { name: /^continue$/i }));
    // step 4 shift rules defaults, step 5 review
    await u.click(await screen.findByRole('button', { name: /^continue$/i }));
    expect(await screen.findByText(/29\.587700, 32\.713100/)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /save and activate site/i }));
    expect(await screen.findByRole('heading', { name: /east gas appraisal/i }, { timeout: 5000 })).toBeInTheDocument();
    // persisted, listed, and audited
    const list = await sitesApi.list({ search: 'East Gas' });
    expect(list.items[0]).toMatchObject({ id: 'SITE-04', status: 'ACTIVE', assignedWorkerCount: 1, geofence: { lat: 29.5877, lng: 32.7131, radiusMeters: 500 } });
    expect((await auditApi.list({ action: 'SITE_CREATED', pageSize: 10 })).items.some((l) => l.entityId === 'SITE-04')).toBe(true);
  });
});

describe('Forms: invalid values, duplicates, empty states', () => {
  it('rejects an invalid worker and a duplicate employee number', async () => {
    await authApi.login({ email: 'admin@sfa.demo', password: 'Admin@12345' });
    renderApp('/workforce');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: /add worker/i }));
    const dlg = await screen.findByRole('dialog');
    await u.click(within(dlg).getByRole('button', { name: /^add worker$/i }));
    expect(await within(dlg).findByText(/enter the full name/i)).toBeInTheDocument();
    expect(within(dlg).getByText(/enter a valid email/i)).toBeInTheDocument();
    await u.type(within(dlg).getByLabelText(/full name/i), 'Test Worker');
    await u.type(within(dlg).getByLabelText(/employee number/i), 'EMP-1007'); // Ahmed Fathy's number
    await u.type(within(dlg).getByLabelText(/phone/i), '+20 100 123 4567');
    await u.type(within(dlg).getByLabelText(/^email/i), 'test.worker@fieldco.demo');
    await u.type(within(dlg).getByLabelText(/job title/i), 'Welder');
    await u.selectOptions(within(dlg).getByLabelText(/department/i), 'Maintenance');
    await u.click(within(dlg).getByRole('button', { name: /^add worker$/i }));
    expect(await within(dlg).findByText(/already belongs to ahmed fathy/i)).toBeInTheDocument();
  });
  it('shows an empty state when a search matches nothing', async () => {
    await authApi.login({ email: 'admin@sfa.demo', password: 'Admin@12345' });
    renderApp('/sites');
    const u = userEvent.setup();
    await screen.findByText('SITE-01');
    await u.type(screen.getByLabelText(/^search$/i), 'zzzz-nothing');
    expect(await screen.findByText(/no sites found/i)).toBeInTheDocument();
  });
  it('fleet page lists all 8 vehicles and filters by status', async () => {
    await authApi.login({ email: 'admin@sfa.demo', password: 'Admin@12345' });
    renderApp('/fleet');
    expect(await screen.findByText('VEH-08')).toBeInTheDocument();
    const u = userEvent.setup();
    await u.selectOptions(screen.getByLabelText(/filter by status/i), 'OUT_OF_SERVICE');
    await waitFor(() => expect(screen.queryByText('VEH-01')).not.toBeInTheDocument());
    expect(screen.getByText('VEH-08')).toBeInTheDocument();
  });
});

describe('Theme', () => {
  it('toggles dark mode and remembers it', async () => {
    await authApi.login({ email: 'admin@sfa.demo', password: 'Admin@12345' });
    renderApp('/overview');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: /switch to dark mode/i }));
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem('sfa.theme')).toBe('dark');
    await u.click(screen.getByRole('button', { name: /switch to light mode/i }));
    expect(document.documentElement).not.toHaveClass('dark');
  });
});
