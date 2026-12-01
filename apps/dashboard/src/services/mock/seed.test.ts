import { describe, it, expect } from 'vitest';
import { buildSeed } from './seed';
import { validateGeofence, computeWorkedHours } from '@/utils/calc';

const db = buildSeed(Date.UTC(2026, 10, 23, 10, 0, 0));
const ids = (a: { id: string }[]) => new Set(a.map((x) => x.id));

describe('seed volumes (spec section 6)', () => {
  it('meets minimum dataset sizes', () => {
    expect(db.users.filter((u) => u.id.startsWith('W-')).length).toBe(30);
    expect(db.sites.length).toBe(3);
    expect(db.vehicles.length).toBe(8);
    expect(db.accounts.length).toBe(4);
    expect(db.attendance.length).toBeGreaterThanOrEqual(100);
    expect(db.reports.length).toBeGreaterThanOrEqual(15);
    expect(db.sessions.length).toBeGreaterThanOrEqual(15);
    expect(db.inspections.length).toBeGreaterThanOrEqual(20);
    expect(db.alerts.length).toBeGreaterThanOrEqual(8);
    expect(db.events.length).toBeGreaterThanOrEqual(10);
    expect(db.audit.length).toBeGreaterThan(20);
  });
  it('is deterministic for the same anchor', () => {
    const again = buildSeed(Date.UTC(2026, 10, 23, 10, 0, 0));
    expect(JSON.stringify(again)).toBe(JSON.stringify(db));
  });
});

describe('referential integrity (the 10 data rules)', () => {
  const users = ids(db.users), sites = ids(db.sites), vehicles = ids(db.vehicles);
  it('1 workers reference existing sites through assignments', () => {
    for (const a of db.assignments) { expect(users.has(a.userId)).toBe(true); expect(sites.has(a.siteId)).toBe(true); }
  });
  it('2 attendance references valid workers and sites, and is assigned', () => {
    for (const r of db.attendance) {
      expect(users.has(r.userId)).toBe(true);
      expect(sites.has(r.siteId)).toBe(true);
      expect(db.assignments.some((a) => a.userId === r.userId && a.siteId === r.siteId)).toBe(true);
    }
  });
  it('3 reports reference valid sites and submitters', () => {
    for (const r of db.reports) { expect(sites.has(r.siteId)).toBe(true); expect(users.has(r.submittedBy!)).toBe(true); }
  });
  it('4 report manpower matches verified attendance', () => {
    for (const r of db.reports) {
      expect(r.manpowerOnSite).toBe(r.manpowerWorkerIds.length);
      for (const uid of r.manpowerWorkerIds) {
        expect(db.attendance.some((a) => a.userId === uid && a.siteId === r.siteId && a.verificationStatus === 'VERIFIED')).toBe(true);
      }
    }
  });
  it('5 sessions reference existing vehicles and drivers', () => {
    for (const s of db.sessions) { expect(vehicles.has(s.vehicleId)).toBe(true); expect(users.has(s.driverId)).toBe(true); }
  });
  it('6 inspections reference valid sessions', () => {
    const sessions = ids(db.sessions);
    for (const i of db.inspections) expect(sessions.has(i.sessionId)).toBe(true);
  });
  it('7 maintenance alerts reference valid vehicles and inspections', () => {
    const insp = ids(db.inspections);
    for (const a of db.alerts) { expect(vehicles.has(a.vehicleId)).toBe(true); if (a.inspectionId) expect(insp.has(a.inspectionId)).toBe(true); }
  });
  it('8 flagged events reference valid records', () => {
    const pools: Record<string, Set<string>> = {
      ATTENDANCE_RECORD: ids(db.attendance), SHIFT_REPORT: ids(db.reports), REPORT_WINDOW: ids(db.windows), MAINTENANCE_ALERT: ids(db.alerts), INSPECTION: ids(db.inspections),
    };
    for (const e of db.events) if (e.relatedEntityType) expect(pools[e.relatedEntityType].has(e.relatedEntityId!)).toBe(true);
  });
  it('9 audit logs reference an actor that exists', () => {
    for (const a of db.audit) expect(users.has(a.actorId)).toBe(true);
  });
  it('10 site coordinates and radii are valid', () => {
    for (const s of db.sites) expect(validateGeofence(s.geofence)).toEqual([]);
  });
});

describe('seed business consistency', () => {
  it('has no biometrics or photos in mock data', () => {
    const json = JSON.stringify(db);
    expect(json).not.toMatch(/data:image|base64/);
    for (const p of db.inspections.flatMap((i) => i.photos)) { expect(p.url).toBeNull(); expect(p.placeholder).toBe(true); }
  });
  it('stores password hashes, never plaintext', () => {
    const json = JSON.stringify(db.accounts);
    expect(json).not.toContain('Admin@12345');
    expect(json).not.toContain('Leader@12345');
  });
  it('counts hours only for verified, complete records', () => {
    for (const r of db.attendance) {
      const res = computeWorkedHours(r, 10);
      if (!r.checkOutAt) expect(res.counted).toBe(false);
      if (r.verificationStatus === 'REJECTED') expect(res.counted).toBe(false);
    }
  });
  it('vehicles marked in use have exactly one active session; no vehicle has two', () => {
    for (const v of db.vehicles) {
      const active = db.sessions.filter((s) => s.vehicleId === v.id && s.status === 'ACTIVE');
      expect(active.length).toBeLessThanOrEqual(1);
      expect(v.status === 'IN_USE').toBe(active.length === 1);
    }
  });
  it('odometers are consistent along each vehicle history', () => {
    for (const s of db.sessions.filter((x) => x.status === 'COMPLETED')) expect(s.endOdometerKm!).toBeGreaterThan(s.startOdometerKm);
  });
  it('missed windows have a flagged event', () => {
    for (const w of db.windows.filter((x) => x.missedAt)) expect(db.events.some((e) => e.id === w.missedEventId && e.type === 'MISSED_REPORTING_WINDOW')).toBe(true);
  });
  it('has globally unique ids per collection and counters ahead of every existing id', () => {
    const colls: Record<string, { id: string }[]> = {
      users: db.users, sites: db.sites, assignments: db.assignments, attendance: db.attendance, reports: db.reports, windows: db.windows, vehicles: db.vehicles,
      sessions: db.sessions, inspections: db.inspections, tripPoints: db.tripPoints, alerts: db.alerts, events: db.events, audit: db.audit,
    };
    for (const [name, list] of Object.entries(colls)) expect(new Set(list.map((x) => x.id)).size, name).toBe(list.length);
    const prefixOf = (id: string) => id.replace(/-\d+$/, '');
    for (const list of Object.values(colls)) {
      for (const { id } of list) {
        if (!/-\d+$/.test(id) || /^[AWL]-/.test(id)) continue;
        const n = Number(id.match(/-(\d+)$/)![1]);
        expect(db.meta.counters[prefixOf(id)] ?? 0, id).toBeGreaterThanOrEqual(n);
      }
    }
  });
  it('never leaves a vehicle Available with an unresolved high-priority fault', () => {
    for (const v of db.vehicles.filter((x) => x.status === 'AVAILABLE')) {
      expect(db.alerts.some((a) => a.vehicleId === v.id && a.status !== 'RESOLVED' && (a.priority === 'HIGH' || a.priority === 'CRITICAL')), v.id).toBe(false);
    }
  });
});
