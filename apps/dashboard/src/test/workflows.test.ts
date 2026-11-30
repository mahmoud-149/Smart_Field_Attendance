import { beforeEach, describe, expect, it } from 'vitest';
import { accountsApi, attendanceApi, auditApi, authApi, dashboardApi, eventsApi, maintenanceApi, reportsApi, sessionsApi, sitesApi, vehiclesApi, workersApi } from '@/api';
import { dropMemoryCache, loadDb } from '@/services/mock/db';
import { ApiError } from '@/types/models';

const photos = (['FRONT', 'REAR', 'LEFT', 'RIGHT', 'DASHBOARD'] as const).map((slot) => ({ slot, fileName: `${slot}.jpg` }));
const shift = { shiftLengthHours: 12, firstShiftStart: '06:00', regularHoursPerShift: 10, reportGraceMinutes: 30, lateToleranceMinutes: 15 };

async function signIn(email = 'admin@sfa.demo', password = 'Admin@12345') {
  return authApi.login({ email, password });
}
const rejects = async (p: Promise<unknown>, status?: number) => {
  const e = await p.then(() => null, (x) => x);
  expect(e).toBeInstanceOf(ApiError);
  if (status) expect((e as ApiError).status).toBe(status);
  return e as ApiError;
};

beforeEach(async () => {
  localStorage.clear();
  dropMemoryCache();
  loadDb();
});

describe('Workflow 1: login & sessions', () => {
  it('rejects bad credentials with a generic message and no session', async () => {
    const e = await rejects(authApi.login({ email: 'admin@sfa.demo', password: 'nope' }), 401);
    expect(e.message).toMatch(/incorrect/i);
    expect(authApi.hasStoredSession()).toBe(false);
    await rejects(authApi.login({ email: 'ghost@sfa.demo', password: 'x' }), 401);
  });
  it('logs in both roles, persists the session, and logs out', async () => {
    const a = await signIn();
    expect(a.user.role).toBe('ADMIN');
    expect(authApi.hasStoredSession()).toBe(true);
    expect((await authApi.me()).email).toBe('admin@sfa.demo');
    await authApi.logout();
    expect(authApi.hasStoredSession()).toBe(false);
    await rejects(authApi.me(), 401);
    const l = await signIn('hossam.leader@sfa.demo', 'Leader@12345');
    expect(l.user.role).toBe('SITE_LEADER');
  });
  it('blocks every write when not signed in (backend-style 401)', async () => {
    await rejects(sitesApi.create({ name: 'X Site', locationLabel: 'x', description: '', geofence: { lat: 1, lng: 1, radiusMeters: 100 }, shift, workers: [] }), 401);
  });
  it('refuses a deactivated account', async () => {
    await signIn();
    const accs = await accountsApi.list();
    const tarek = accs.find((a) => a.email.startsWith('tarek'))!;
    await accountsApi.setActive(tarek.id, false);
    await authApi.logout();
    await rejects(authApi.login({ email: tarek.email, password: 'Leader@12345' }), 403);
  });
});

describe('Workflow 2 + 9: create site and geofence, audit trail', () => {
  it('creates, validates, edits, deactivates a site and records previous/new values', async () => {
    await signIn();
    const workers = (await workersApi.listAll()).filter((w) => w.isActive && w.enrollmentStatus === 'ENROLLED').slice(0, 3);
    await rejects(sitesApi.create({ name: 'Bad Site', locationLabel: 'x', description: '', geofence: { lat: 95, lng: 10, radiusMeters: -5 }, shift, workers: [] }), 422);
    await rejects(sitesApi.create({ name: 'North Drilling Site', locationLabel: 'dup', description: '', geofence: { lat: 30, lng: 30, radiusMeters: 100 }, shift, workers: [] }), 422);

    const created = await sitesApi.create({
      name: 'East Gas Appraisal', locationLabel: 'Ras Sudr, South Sinai', description: 'New appraisal well', geofence: { lat: 29.5877, lng: 32.7131, radiusMeters: 500 }, shift,
      workers: workers.map((w, i) => ({ userId: w.id, shiftGroup: i % 2 ? 'B' : 'A' })),
    });
    expect(created.id).toBe('SITE-04');
    expect(created.status).toBe('ACTIVE');
    expect(created.assignedWorkerCount).toBe(3);
    const list = await sitesApi.list({ search: 'East Gas' });
    expect(list.items.map((s) => s.id)).toContain('SITE-04');
    const detail = await sitesApi.get('SITE-04');
    expect(detail.geofence).toEqual({ lat: 29.5877, lng: 32.7131, radiusMeters: 500 });
    expect(detail.assignments.length).toBe(3);

    await sitesApi.update('SITE-04', { name: 'East Gas Appraisal', locationLabel: 'Ras Sudr, South Sinai', description: 'New appraisal well', geofence: { lat: 29.59, lng: 32.72, radiusMeters: 650 }, shift });
    const logs = (await auditApi.list({ entityType: 'GEOFENCE', pageSize: 50 })).items;
    const change = logs.find((l) => l.entityId === 'SITE-04')!;
    expect(change.previousValue).toEqual({ lat: 29.5877, lng: 32.7131, radiusMeters: 500 });
    expect(change.newValue).toEqual({ lat: 29.59, lng: 32.72, radiusMeters: 650 });
    const all = (await auditApi.list({ pageSize: 100 })).items.map((l) => l.action);
    expect(all).toContain('SITE_CREATED');
    expect(all).toContain('GEOFENCE_CHANGED');

    await sitesApi.setStatus('SITE-04', 'INACTIVE');
    await sitesApi.setStatus('SITE-04', 'ACTIVE');
    const history = await sitesApi.history('SITE-04');
    const actions = history.map((h) => h.action);
    expect(actions).toEqual(expect.arrayContaining(['SITE_CREATED', 'GEOFENCE_CHANGED', 'SITE_DEACTIVATED', 'SITE_ACTIVATED', 'WORKER_ASSIGNED']));
    // site geometry is exactly what the mobile app needs
    const forMobile = (await sitesApi.list({ pageSize: 50 })).items.find((s) => s.id === 'SITE-04')!;
    expect(Object.keys(forMobile.geofence).sort()).toEqual(['lat', 'lng', 'radiusMeters']);
  });
  it('refuses to deactivate a site with workers checked in', async () => {
    await signIn();
    const live = await dashboardApi.live();
    const busy = live.sites.find((s) => s.present.length > 0);
    if (busy) await rejects(sitesApi.setStatus(busy.site.id, 'INACTIVE'), 409);
  });
});

describe('Workflow 3: workforce', () => {
  it('adds, edits, assigns to multiple sites, deactivates; stats follow', async () => {
    await signIn();
    const before = (await dashboardApi.overview()).cards;
    const w = await workersApi.create({ fullName: 'Karim Adel', employeeNumber: 'EMP-7777', phone: '+20 100 000 1111', email: 'karim.adel@fieldco.demo', jobTitle: 'Floorhand', department: 'Drilling' });
    expect(w.id).toMatch(/^W-\d{3}$/);
    expect(w.enrollmentStatus).toBe('NOT_ENROLLED');
    await rejects(workersApi.create({ fullName: 'Other', employeeNumber: 'EMP-7777', phone: '+20 100 000 1112', email: 'o@fieldco.demo', jobTitle: 'x', department: 'y' }), 422);
    await rejects(workersApi.create({ fullName: 'Bad', employeeNumber: 'EMP-1', phone: 'abc', email: 'nope', jobTitle: '', department: '' }), 422);
    await workersApi.update(w.id, { fullName: 'Karim Adel Hassan', employeeNumber: 'EMP-7777', phone: '+20 100 000 1111', email: 'karim.adel@fieldco.demo', jobTitle: 'Roughneck', department: 'Drilling' });
    const withSites = await workersApi.setAssignments(w.id, [{ siteId: 'SITE-01', shiftGroup: 'A' }, { siteId: 'SITE-03', shiftGroup: 'B' }]);
    expect(withSites.assignedSiteIds.sort()).toEqual(['SITE-01', 'SITE-03']);
    const afterRemove = await workersApi.setAssignments(w.id, [{ siteId: 'SITE-03', shiftGroup: 'B' }]);
    expect(afterRemove.assignedSiteIds).toEqual(['SITE-03']);
    await rejects(workersApi.setAssignments(w.id, [{ siteId: 'SITE-99', shiftGroup: 'A' }]), 422);
    const mid = (await dashboardApi.overview()).cards;
    expect(mid.totalWorkers).toBe(before.totalWorkers + 1);
    expect(mid.activeWorkers).toBe(before.activeWorkers + 1);
    await workersApi.setStatus(w.id, false);
    const end = (await dashboardApi.overview()).cards;
    expect(end.activeWorkers).toBe(before.activeWorkers);
    expect(end.totalWorkers).toBe(before.totalWorkers + 1);
  });
});

describe('Workflow 4: attendance rules', () => {
  it('computes hours only from verified, complete records and treats missing check-outs separately', async () => {
    await signIn();
    const all = await attendanceApi.list({ pageSize: 500 });
    expect(all.total).toBeGreaterThanOrEqual(100);
    for (const r of all.items) {
      if (r.hoursCounted) {
        expect(r.verificationStatus).toBe('VERIFIED');
        expect(r.checkOutVerified).toBe(true);
        const expected = Math.round(((new Date(r.checkOutAt!).getTime() - new Date(r.checkInAt).getTime()) / 3_600_000) * 100) / 100;
        expect(r.hours).toBe(expected);
        expect(r.overtime).toBe(Math.max(0, Math.round((expected - (r.siteId === 'SITE-03' ? 8 : 10)) * 100) / 100));
      } else {
        expect(r.hours).toBe(0);
        expect(r.overtime).toBe(0);
      }
    }
    const site = await attendanceApi.list({ siteId: 'SITE-02', pageSize: 500 });
    expect(site.items.every((r) => r.siteId === 'SITE-02')).toBe(true);
    expect(site.total).toBeLessThan(all.total);
    expect(all.totals.missingCheckouts).toBeGreaterThan(0);
    const missing = all.items.filter((r) => !r.checkOutAt && r.verificationStatus === 'VERIFIED');
    expect(missing.every((r) => r.status === 'INCOMPLETE')).toBe(true);
    expect(missing.every((r) => !r.hoursCounted)).toBe(true);
    const worker = all.items.find((r) => r.hoursCounted)!;
    const wa = await attendanceApi.forWorker(worker.userId);
    expect(wa.items.every((r) => r.userId === worker.userId)).toBe(true);
    const day = await attendanceApi.summary({ period: 'day' });
    const week = await attendanceApi.summary({ period: 'week' });
    const month = await attendanceApi.summary({ period: 'month' });
    expect(day.length).toBeGreaterThan(week.length - 1);
    expect(month.reduce((s, r) => s + r.records, 0)).toBe(all.total);
    expect(Math.round(day.reduce((s, r) => s + r.hours, 0) * 100) / 100).toBeCloseTo(all.totals.hours, 1);
  });
});

describe('Workflow 5: shift reports', () => {
  it('submits a report for an open window with derived manpower; flags missed windows', async () => {
    await signIn('hossam.leader@sfa.demo', 'Leader@12345');
    const open = await reportsApi.windows({ state: 'OPEN' });
    expect(open.length).toBeGreaterThanOrEqual(1);
    const w = open[0];
    const draft = await reportsApi.draft(w.id);
    expect(draft.manpowerOnSite).toBe(w.derivedManpower);
    const input = { windowId: w.id, workCompleted: 'Drilled ahead 34 m, circulated and surveyed.', progress: { label: 'Drilled depth', value: 520, unit: 'm' }, equipment: [{ name: 'Mud Pump #1', condition: 'FAILED' as const, note: 'Liner washout' }], incidents: ['Minor hose leak'], hseEvents: [], delays: ['2 h NPT'], delayCauses: ['Pump repair'] };
    await rejects(reportsApi.submit({ ...input, workCompleted: 'short' }), 422);
    await rejects(reportsApi.submit({ ...input, equipment: [{ name: 'Mud Pump #1', condition: 'FAILED', note: '' }] }), 422);
    const rpt = await reportsApi.submit(input);
    expect(rpt.manpowerOnSite).toBe(draft.manpowerOnSite);
    expect(rpt.shiftIdentifier).toBe(w.shiftIdentifier);
    expect(rpt.origin).toBe('DASHBOARD_DEMO');
    expect(rpt.hasIncident).toBe(true);
    expect(rpt.hasEquipmentFailure).toBe(true);
    await rejects(reportsApi.submit(input), 409);
    const archive = await reportsApi.list({ siteId: w.siteId, pageSize: 100 });
    expect(archive.items[0].id).toBe(rpt.id); // newest window first
    expect((await reportsApi.list({ incidentsOnly: true, pageSize: 100 })).items.some((r) => r.id === rpt.id)).toBe(true);
    expect((await reportsApi.list({ equipmentFailuresOnly: true, pageSize: 100 })).items.every((r) => r.hasEquipmentFailure)).toBe(true);
    expect((await reportsApi.windows({ siteId: w.siteId })).find((x) => x.id === w.id)!.state).toBe('SUBMITTED');
    const reviewed = await reportsApi.review(rpt.id, 'Looks right');
    expect(reviewed.status).toBe('REVIEWED');
  });
  it('simulating a missed deadline creates the missed window and a flagged event', async () => {
    await signIn();
    const open = (await reportsApi.windows({ state: 'OPEN' }))[0];
    const eventsBefore = (await eventsApi.list({ type: 'MISSED_REPORTING_WINDOW', pageSize: 100 })).total;
    const res = await reportsApi.simulateMissed(open.id);
    expect(res.state).toBe('MISSED');
    const ev = await eventsApi.list({ type: 'MISSED_REPORTING_WINDOW', pageSize: 100 });
    expect(ev.total).toBe(eventsBefore + 1);
    expect(ev.items.some((e) => e.relatedEntityId === open.id)).toBe(true);
    await rejects(reportsApi.simulateMissed(open.id), 409);
    await rejects(reportsApi.submit({ windowId: open.id, workCompleted: 'Too late to submit this one.', progress: { label: 'd', value: 1, unit: 'm' }, equipment: [{ name: 'x', condition: 'OPERATIONAL', note: '' }], incidents: [], hseEvents: [], delays: [], delayCauses: [] }), 409);
  });
});

describe('Workflow 6 + 7: fleet, sessions, inspections, maintenance', () => {
  it('runs a full vehicle custody cycle with validation and creates a maintenance alert', async () => {
    await signIn();
    const v = await vehiclesApi.create({ plateNumber: 'tst 1234', vehicleType: 'Pickup', make: 'Toyota', model: 'Hilux', year: 2024, odometerKm: 1000, fuelLevel: 'FULL', currentSiteId: 'SITE-01' });
    expect(v.plateNumber).toBe('TST 1234');
    expect(v.status).toBe('AVAILABLE');
    await rejects(vehiclesApi.create({ plateNumber: 'TST  1234', vehicleType: 'Pickup', make: 'T', model: 'H', year: 2024, odometerKm: 0, fuelLevel: 'FULL', currentSiteId: null }), 422);
    const drivers = (await workersApi.listAll()).filter((w) => w.jobTitle.includes('Driver') && w.isActive);
    const free = drivers.filter((d) => d.currentStatus !== 'INACTIVE');
    const live = await sessionsApi.list({ status: 'ACTIVE', pageSize: 50 });
    const busyDrivers = new Set(live.items.map((s) => s.driverId));
    const driver = free.find((d) => !busyDrivers.has(d.id))!;
    const loc = { lat: 30.4172, lng: 30.3445 };
    const pre = { photos, odometerKm: 1000, fuelLevel: 'FULL' as const, warningLightsOn: false, existingDamage: false };
    await rejects(sessionsApi.start({ vehicleId: v.id, driverId: driver.id, startLocation: loc, preTrip: { ...pre, photos: photos.slice(0, 3) } }), 422);
    await rejects(sessionsApi.start({ vehicleId: v.id, driverId: driver.id, startLocation: loc, preTrip: { ...pre, odometerKm: 900 } }), 422);
    await rejects(sessionsApi.start({ vehicleId: v.id, driverId: driver.id, startLocation: loc, preTrip: { ...pre, warningLightsOn: true } }), 422); // description required
    const session = await sessionsApi.start({ vehicleId: v.id, driverId: driver.id, startLocation: loc, preTrip: pre });
    expect(session.status).toBe('ACTIVE');
    expect((await vehiclesApi.get(v.id)).status).toBe('IN_USE');
    // double-claim prevention
    const other = free.find((d) => d.id !== driver.id && !busyDrivers.has(d.id))!;
    const e1 = await rejects(sessionsApi.start({ vehicleId: v.id, driverId: other.id, startLocation: loc, preTrip: pre }), 409);
    expect(e1.message).toMatch(/already claimed/i);
    await rejects(vehiclesApi.setStatus(v.id, 'AVAILABLE'), 409);
    await rejects(vehiclesApi.setActive(v.id, false), 409);
    await dashboardApi.simulationTick();
    expect((await sessionsApi.trips(session.id)).length).toBeGreaterThanOrEqual(2);
    // negative distance rejected
    const endBase = { sessionId: session.id, endLocation: { lat: 30.45, lng: 30.4 }, dashboardPhotoFileName: 'dash.jpg', fuelLevel: 'HALF' as const, damageChecklist: [{ area: 'Tyres', damaged: false }], reportedIssues: [] as string[] };
    const neg = await rejects(sessionsApi.end({ ...endBase, finalOdometerKm: 990 }), 422);
    expect(neg.message).toMatch(/cannot be lower/i);
    await rejects(sessionsApi.end({ ...endBase, finalOdometerKm: 1050, damageChecklist: [{ area: 'Tyres', damaged: true }] }), 422);
    const out = await sessionsApi.end({ ...endBase, finalOdometerKm: 1068.5, reportedIssues: ['Brake pedal feels soft after the descent.'], issueCategory: 'BRAKE_PROBLEM', issuePriority: 'CRITICAL' });
    expect(out.distanceKm).toBe(68.5);
    expect(out.session.status).toBe('COMPLETED');
    expect(out.alert?.status).toBe('OPEN');
    const veh = await vehiclesApi.get(v.id);
    expect(veh.odometerKm).toBe(1068.5);
    expect(veh.status).toBe('UNDER_MAINTENANCE'); // critical fault withholds the vehicle
    expect(veh.sessions.length).toBe(1);
    expect((await sessionsApi.inspections(session.id)).map((i) => i.type)).toEqual(['PRE_TRIP', 'POST_TRIP']);
    // tracking stopped: ticks no longer add points to a completed session
    const n = (await sessionsApi.trips(session.id)).length;
    await dashboardApi.simulationTick();
    expect((await sessionsApi.trips(session.id)).length).toBe(n);
    await rejects(sessionsApi.end({ ...endBase, finalOdometerKm: 1100 }), 409);

    // Workflow 7: maintenance
    const alert = out.alert!;
    expect((await eventsApi.list({ type: 'REPORTED_VEHICLE_FAULT', pageSize: 100 })).items.some((e) => e.relatedEntityId === alert.id)).toBe(true);
    await rejects(maintenanceApi.setStatus(alert.id, { status: 'RESOLVED' }), 422); // resolution required
    await maintenanceApi.setStatus(alert.id, { status: 'UNDER_REVIEW' });
    await rejects(maintenanceApi.setStatus(alert.id, { status: 'OPEN' }), 409);
    await maintenanceApi.setStatus(alert.id, { status: 'IN_PROGRESS' });
    const done = await maintenanceApi.setStatus(alert.id, { status: 'RESOLVED', resolutionDetails: 'Replaced brake pads and bled the system.' });
    expect(done.alert.resolutionDetails).toMatch(/brake pads/);
    expect(done.vehicleStatusChange).toEqual({ vehicleId: v.id, from: 'UNDER_MAINTENANCE', to: 'AVAILABLE' });
    expect((await vehiclesApi.get(v.id)).status).toBe('AVAILABLE');
    await rejects(maintenanceApi.setStatus(alert.id, { status: 'OPEN' }), 409);
  });
  it('keeps unresolved high-priority faults from being marked available', async () => {
    await signIn();
    const alerts = await maintenanceApi.list({ pageSize: 50 });
    const crit = alerts.items.find((a) => a.priority === 'CRITICAL' && a.status !== 'RESOLVED')!;
    await rejects(vehiclesApi.setStatus(crit.vehicleId, 'AVAILABLE'), 409);
  });
});

describe('Workflow 8: flagged events', () => {
  it('adds notes, reviews, resolves, never deletes', async () => {
    await signIn();
    const before = await eventsApi.list({ status: 'NEW', pageSize: 100 });
    const ev = before.items[0];
    await rejects(eventsApi.review(ev.id, { status: 'REVIEWED' }), 422); // note required
    const r1 = await eventsApi.review(ev.id, { status: 'IN_REVIEW', note: 'Looking into device logs.' });
    expect(r1.reviewNotes.length).toBe(1);
    const r2 = await eventsApi.review(ev.id, { status: 'REVIEWED', note: 'Confirmed with the supervisor.' });
    expect(r2.reviewStatus).toBe('REVIEWED');
    expect(r2.reviewedBy).toBeTruthy();
    expect((await eventsApi.get(ev.id)).reviewStatus).toBe('REVIEWED');
    await eventsApi.review(ev.id, { status: 'RESOLVED' });
    await rejects(eventsApi.review(ev.id, { status: 'NEW', note: 'reopen' }), 409);
    const total = (await eventsApi.list({ pageSize: 500 })).total;
    expect(total).toBeGreaterThanOrEqual(10);
    expect((await eventsApi.get(ev.id)).reviewNotes.length).toBe(2);
  });
});

describe('Workflow 10: persistence and reset', () => {
  it('survives a reload and resets to seed data', async () => {
    await signIn();
    await workersApi.create({ fullName: 'Persist Test', employeeNumber: 'EMP-4242', phone: '+20 100 222 3333', email: 'persist@fieldco.demo', jobTitle: 'Welder', department: 'Maintenance' });
    await sitesApi.setStatus('SITE-03', 'INACTIVE').catch(() => undefined);
    const countBefore = (await workersApi.list({ pageSize: 500 })).total;
    expect(countBefore).toBe(31);
    dropMemoryCache(); // simulates a browser refresh: memory gone, localStorage kept
    expect((await workersApi.list({ pageSize: 500 })).total).toBe(31);
    expect((await authApi.me()).email).toBe('admin@sfa.demo'); // session survives too
    await dashboardApi.resetDemoData();
    expect((await workersApi.list({ pageSize: 500 })).total).toBe(30);
    expect((await sitesApi.list()).items.every((s) => s.status === 'ACTIVE')).toBe(true);
  });
  it('recovers from corrupted storage by reseeding', async () => {
    localStorage.setItem('sfa.db.v1', '{not json');
    dropMemoryCache();
    expect(loadDb().sites.length).toBe(3);
  });
});

describe('Audit log is append-only', () => {
  it('exposes no mutation API and keeps entries after reset-free operations', async () => {
    await signIn();
    expect(Object.keys(auditApi).sort()).toEqual(['facets', 'list']);
    const before = (await auditApi.list({ pageSize: 500 })).total;
    await workersApi.setStatus('W-001', false);
    await workersApi.setStatus('W-001', true);
    const after = (await auditApi.list({ pageSize: 500 })).total;
    expect(after).toBe(before + 2);
  });
});

describe('Accounts', () => {
  it('protects the last administrator and the current user', async () => {
    await signIn();
    const accs = await accountsApi.list();
    const me = accs.find((a) => a.email === 'admin@sfa.demo')!;
    const other = accs.find((a) => a.email.startsWith('dalia'))!;
    await rejects(accountsApi.setActive(me.id, false), 409);
    await accountsApi.setActive(other.id, false);
    await rejects(accountsApi.update(me.id, { fullName: me.fullName, email: me.email, role: 'SITE_LEADER' }), 409);
    await rejects(accountsApi.create({ fullName: 'Weak Pass', email: 'weak@sfa.demo', role: 'ADMIN', password: 'short' }), 422);
    const created = await accountsApi.create({ fullName: 'New Leader', email: 'new.leader@sfa.demo', role: 'SITE_LEADER', password: 'Secret#2026' });
    expect(created.role).toBe('SITE_LEADER');
    expect(JSON.stringify(created)).not.toMatch(/hash|Secret/);
    await authApi.logout();
    expect((await authApi.login({ email: 'new.leader@sfa.demo', password: 'Secret#2026' })).user.role).toBe('SITE_LEADER');
  });
  it('resets demo credentials', async () => {
    await signIn();
    const me = (await accountsApi.list()).find((a) => a.email === 'admin@sfa.demo')!;
    await accountsApi.update(me.id, { fullName: me.fullName, email: me.email, role: 'ADMIN', password: 'Changed#999' });
    await authApi.logout();
    await rejects(authApi.login({ email: 'admin@sfa.demo', password: 'Admin@12345' }), 401);
    await authApi.login({ email: 'admin@sfa.demo', password: 'Changed#999' });
    await accountsApi.resetDemoCredentials();
    await authApi.logout();
    await authApi.login({ email: 'admin@sfa.demo', password: 'Admin@12345' });
  });
});

describe('Overview statistics come from live data', () => {
  it('returns all 10 cards and 7 chart datasets that react to changes', async () => {
    await signIn();
    const o = await dashboardApi.overview();
    expect(Object.keys(o.cards)).toHaveLength(10);
    expect(o.attendanceTrend.length).toBe(10);
    expect(o.workforceBySite.length).toBe(3);
    expect(o.maintenanceByStatus.reduce((s, x) => s + x.value, 0)).toBe(9);
    expect(o.cards.openMaintenance).toBe(o.maintenanceByStatus.filter((x) => x.name !== 'RESOLVED').reduce((s, x) => s + x.value, 0));
    const alert = (await maintenanceApi.list({ status: 'OPEN', pageSize: 5 })).items[0];
    await maintenanceApi.setStatus(alert.id, { status: 'UNDER_REVIEW' });
    const o2 = await dashboardApi.overview();
    expect(o2.maintenanceByStatus.find((x) => x.name === 'OPEN')!.value).toBe(o.maintenanceByStatus.find((x) => x.name === 'OPEN')!.value - 1);
  });
});
