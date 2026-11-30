import type { LiveOperations, LiveSiteStatus, LiveVehicle, OverviewStats } from '@/types/api';
import type { AppPreferences, AttendanceRecord, GeoPoint, Severity } from '@/types/models';
import type { DbState } from '@/types/db';
import { MS_DAY, MS_HOUR, MS_MIN, shiftWindowAt, siteDateKey } from '@/utils/time';
import { audit, conflict, delay, invalid, nextId, notFound, persist, read, requireActor, resetDb, write, loadDb } from '../mock/db';
import { toAttendanceRow, toSiteRow, windowState, toWindowRow, workerIdsAt } from './shared';
import { toVehicleRow, toSessionRow } from './fleet.repo';
import { config } from '@/config';

const PRESENT_MAX_AGE = 16 * MS_HOUR;
const isPresent = (r: AttendanceRecord, now: number) => r.verificationStatus === 'VERIFIED' && !r.checkOutAt && now - new Date(r.checkInAt).getTime() < PRESENT_MAX_AGE;

/** Dashboard statistics. Everything is computed from the current database on every call. */
export async function getOverview(): Promise<OverviewStats> {
  await delay();
  return read((db) => {
    const now = Date.now();
    const today = siteDateKey(now);
    const activeSites = db.sites.filter((s) => s.status === 'ACTIVE');
    const workers = db.users.filter((u) => db.userRoles.some((r) => r.userId === u.id && db.roles.find((x) => x.id === r.roleId)?.name === 'WORKER'));
    const activeWorkers = workers.filter((w) => w.isActive);
    const todayRecs = db.attendance.filter((r) => siteDateKey(r.checkInAt) === today);
    const presentToday = new Set(todayRecs.filter((r) => r.verificationStatus === 'VERIFIED').map((r) => r.userId));

    // Absent today: active workers rostered (via shift group) in a shift that has already started today, with no verified check-in in that shift.
    let absent = 0;
    const absentIds = new Set<string>();
    for (const site of activeSites) {
      const w = shiftWindowAt(site.shift, site.code, now);
      for (const a of db.assignments.filter((x) => x.siteId === site.id && !x.unassignedAt && x.shiftGroup === w.letter)) {
        const u = activeWorkers.find((x) => x.id === a.userId);
        if (!u || absentIds.has(u.id)) continue;
        const graceOver = now > w.start + site.shift.lateToleranceMinutes * MS_MIN;
        const has = db.attendance.some((r) => r.userId === u.id && r.siteId === site.id && r.verificationStatus === 'VERIFIED' && new Date(r.checkInAt).getTime() >= w.start - 2 * MS_HOUR && new Date(r.checkInAt).getTime() < w.end);
        if (graceOver && !has) { absentIds.add(u.id); absent++; }
      }
    }

    const dayKeys = Array.from({ length: 10 }, (_, i) => siteDateKey(now - (9 - i) * MS_DAY));
    const rows = db.attendance.map((r) => toAttendanceRow(db, r));
    const trend = dayKeys.map((date) => {
      const d = rows.filter((r) => siteDateKey(r.checkInAt) === date);
      return { date: date.slice(5), present: d.filter((r) => r.status === 'COMPLETE').length, incomplete: d.filter((r) => r.status === 'INCOMPLETE').length, flagged: d.filter((r) => r.status === 'FLAGGED').length };
    });
    const hoursByDay = dayKeys.map((date) => ({ date: date.slice(5), hours: Math.round(rows.filter((r) => siteDateKey(r.checkInAt) === date && r.hoursCounted).reduce((s, r) => s + r.hours, 0) * 10) / 10 }));
    const statusCounts = { Complete: 0, Incomplete: 0, Flagged: 0 };
    for (const r of rows) statusCounts[r.status === 'COMPLETE' ? 'Complete' : r.status === 'INCOMPLETE' ? 'Incomplete' : 'Flagged']++;
    const openAlerts = db.alerts.filter((a) => a.status !== 'RESOLVED');
    const pendingWindows = db.windows.filter((w) => windowState(w, now) === 'OPEN');
    const newEvents = db.events.filter((e) => e.reviewStatus === 'NEW' || e.reviewStatus === 'IN_REVIEW');
    const sevRank: Record<Severity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

    const pendingActions: OverviewStats['pendingActions'] = [
      ...pendingWindows.map((w) => ({ id: w.id, kind: 'REPORT_DUE', label: `Report due: ${w.shiftIdentifier} (${db.sites.find((s) => s.id === w.siteId)!.name})`, to: '/shift-reports?tab=windows', severity: 'MEDIUM' as Severity })),
      ...db.reports.filter((r) => r.status === 'SUBMITTED').slice(0, 3).map((r) => ({ id: r.id, kind: 'REPORT_REVIEW', label: `Review report ${r.shiftIdentifier}`, to: `/shift-reports/${r.id}`, severity: 'LOW' as Severity })),
      ...openAlerts.filter((a) => a.status === 'OPEN').map((a) => ({ id: a.id, kind: 'MAINTENANCE', label: `Triage ${a.id}: ${db.vehicles.find((v) => v.id === a.vehicleId)!.plateNumber} ${a.category.replace(/_/g, ' ').toLowerCase()}`, to: '/maintenance', severity: a.priority })),
      ...newEvents.filter((e) => e.reviewStatus === 'NEW').slice(0, 5).map((e) => ({ id: e.id, kind: 'EVENT', label: `Review ${e.type.replace(/_/g, ' ').toLowerCase()} event ${e.id}`, to: `/flagged-events?event=${e.id}`, severity: e.severity })),
    ].sort((a, b) => sevRank[a.severity] - sevRank[b.severity]).slice(0, 8);

    const eventRows = [...db.events].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, 6).map((e) => ({
      ...e, workerName: e.workerId ? db.users.find((u) => u.id === e.workerId)?.fullName ?? null : null, siteName: e.siteId ? db.sites.find((s) => s.id === e.siteId)?.name ?? null : null,
      plateNumber: e.vehicleId ? db.vehicles.find((v) => v.id === e.vehicleId)?.plateNumber ?? null : null,
    }));
    const reportRows = [...db.reports].sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '')).slice(0, 5).map((r) => ({
      ...r, siteName: db.sites.find((s) => s.id === r.siteId)?.name ?? r.siteId, submittedByName: r.submittedBy ? db.users.find((u) => u.id === r.submittedBy)?.fullName ?? null : null,
      hasIncident: r.incidents.length > 0, hasEquipmentFailure: r.equipment.some((e) => e.condition === 'FAILED'),
    }));
    const windowStartCut = now - 14 * MS_DAY;
    return {
      generatedAt: new Date(now).toISOString(),
      cards: {
        totalWorkers: workers.length, activeWorkers: activeWorkers.length, presentToday: presentToday.size, absentToday: absent, activeSites: activeSites.length,
        activeVehicles: db.vehicles.filter((v) => v.isActive).length, vehiclesInUse: db.vehicles.filter((v) => v.status === 'IN_USE').length, pendingReports: pendingWindows.length,
        openMaintenance: openAlerts.length, flaggedEvents: newEvents.length,
      },
      attendanceTrend: trend,
      workforceBySite: db.sites.map((s) => ({ site: s.name, workers: workerIdsAt(db, s.id).length })),
      statusDistribution: Object.entries(statusCounts).map(([name, value]) => ({ name, value })),
      workingHours: hoursByDay,
      overtime: db.sites.map((s) => ({ site: s.name, overtime: Math.round(rows.filter((r) => r.siteId === s.id && r.hoursCounted && new Date(r.checkInAt).getTime() > windowStartCut).reduce((x, r) => x + r.overtime, 0) * 10) / 10 })),
      vehicleUtilization: db.vehicles.map((v) => {
        const s = db.sessions.filter((x) => x.vehicleId === v.id);
        return { vehicle: v.plateNumber, sessions: s.length, km: Math.round(s.reduce((a, x) => a + ((x.endOdometerKm ?? x.startOdometerKm) - x.startOdometerKm), 0)) };
      }),
      maintenanceByStatus: (['OPEN', 'UNDER_REVIEW', 'IN_PROGRESS', 'RESOLVED'] as const).map((s) => ({ name: s.replace('_', ' '), value: db.alerts.filter((a) => a.status === s).length })),
      recentAttendance: rows.slice().sort((a, b) => b.syncedAt.localeCompare(a.syncedAt)).slice(0, 8),
      latestReports: reportRows,
      recentEvents: eventRows,
      vehicleStatus: (['AVAILABLE', 'IN_USE', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE'] as const).map((status) => ({ status, count: db.vehicles.filter((v) => v.status === status).length })),
      activeSites: activeSites.map((s) => toSiteRow(db, s)),
      pendingActions,
    };
  });
}

export async function getLiveOperations(siteId?: string): Promise<LiveOperations> {
  await delay();
  return read((db) => {
    const now = Date.now();
    const sites = db.sites.filter((s) => s.status === 'ACTIVE' && (!siteId || s.id === siteId));
    const live: LiveSiteStatus[] = sites.map((site) => {
      const w = shiftWindowAt(site.shift, site.code, now);
      const inWindow = db.attendance.filter((r) => r.siteId === site.id && new Date(r.checkInAt).getTime() >= w.start - 2 * MS_HOUR && new Date(r.checkInAt).getTime() < w.end).map((r) => toAttendanceRow(db, r));
      const sw = db.windows.find((x) => x.siteId === site.id && x.shiftIdentifier === w.shiftIdentifier);
      return {
        site, present: db.attendance.filter((r) => r.siteId === site.id && isPresent(r, now)).map((r) => toAttendanceRow(db, r)),
        checkedInCount: inWindow.filter((r) => r.verificationStatus === 'VERIFIED').length, checkedOut: inWindow.filter((r) => !!r.checkOutAt && r.verificationStatus === 'VERIFIED'), checkedOutCount: inWindow.filter((r) => !!r.checkOutAt && r.verificationStatus === 'VERIFIED').length,
        incomplete: inWindow.filter((r) => r.status === 'INCOMPLETE' && !isPresent(r, now)), lastSyncAt: inWindow.map((r) => r.syncedAt).sort().pop() ?? null, currentWindow: sw ? toWindowRow(db, sw, now) : null,
      };
    });
    const vehicles: LiveVehicle[] = db.vehicles.filter((v) => v.isActive).map((v) => {
      const active = db.sessions.find((s) => s.vehicleId === v.id && s.status === 'ACTIVE');
      return {
        vehicle: toVehicleRow(db, v), session: active ? toSessionRow(db, active) : null, position: v.lastKnownLocation,
        trail: active ? db.tripPoints.filter((t) => t.sessionId === active.id).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)) : [],
      };
    });
    return { generatedAt: new Date(now).toISOString(), sites: live, vehicles, simulated: db.prefs.simulation.enabled };
  });
}

/**
 * Simulation tick (DEMO / SIMULATED). Advances every ACTIVE vehicle session a short step toward a nearby waypoint.
 * Only touches ACTIVE sessions, so tracking really stops once a session is released. Never runs in api mode.
 */
export async function simulationTick(): Promise<{ moved: number }> {
  if (config.dataMode !== 'mock') return { moved: 0 };
  const db0 = loadDb();
  if (!db0.prefs.simulation.enabled) return { moved: 0 };
  return write((db) => {
    let moved = 0;
    const now = Date.now();
    for (const s of db.sessions.filter((x) => x.status === 'ACTIVE')) {
      const v = db.vehicles.find((x) => x.id === s.vehicleId);
      if (!v) continue;
      const pts = db.tripPoints.filter((t) => t.sessionId === s.id).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
      const last = pts[pts.length - 1] ?? { lat: s.startLocation.lat, lng: s.startLocation.lng };
      const heading = (parseInt(s.id.replace(/\D/g, ''), 10) % 360) * (Math.PI / 180) + pts.length * 0.05;
      const step = 0.0016 + (pts.length % 3) * 0.0003;
      const lat = +(last.lat + Math.cos(heading) * step).toFixed(6);
      const lng = +(last.lng + Math.sin(heading) * step).toFixed(6);
      db.tripPoints.push({ id: nextId(db, 'TP', 5), sessionId: s.id, recordedAt: new Date(now).toISOString(), lat, lng, speedKmh: 40 + ((pts.length * 7) % 25) });
      v.lastKnownLocation = { lat, lng, at: new Date(now).toISOString() };
      moved++;
    }
    return { moved };
  });
}

/** DEMO control: add a verified check-in inside the geofence for an assigned, enrolled worker who is not on site. */
export async function simulateCheckIn(siteId: string): Promise<AttendanceRecord> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const site = db.sites.find((s) => s.id === siteId);
    if (!site) throw notFound('Site', siteId);
    if (site.status !== 'ACTIVE') throw conflict(`${site.name} is inactive.`);
    const now = Date.now();
    const candidates = workerIdsAt(db, siteId).filter((uid) => {
      const u = db.users.find((x) => x.id === uid)!;
      const enrolled = db.faceEmbeddings.find((f) => f.userId === uid)?.status === 'ENROLLED';
      const busy = db.attendance.some((r) => r.userId === uid && isPresent(r, now));
      return u.isActive && enrolled && !busy;
    });
    if (!candidates.length) throw conflict('Every enrolled, active worker assigned to this site is already checked in somewhere.');
    const uid = candidates[db.attendance.length % candidates.length];
    const g = site.geofence;
    const offset = (g.radiusMeters * 0.4) / 111_320;
    const rec: AttendanceRecord = {
      id: nextId(db, 'ATT', 6), userId: uid, siteId, checkInAt: new Date(now).toISOString(), checkOutAt: null, checkInLocation: { lat: +(g.lat + offset * 0.5).toFixed(6), lng: +(g.lng + offset * 0.3).toFixed(6) },
      checkOutLocation: null, faceMatch: 'PASSED', liveness: 'PASSED', mockLocation: false, insideGeofence: true, verificationStatus: 'VERIFIED', checkOutVerified: false, syncedAt: new Date(now).toISOString(), origin: 'DASHBOARD_DEMO',
    };
    db.attendance.push(rec);
    audit(db, actor, 'DEMO_CHECKIN_SIMULATED', 'SYSTEM', rec.id, null, { userId: uid, siteId }, `Demo check-in simulated for ${db.users.find((u) => u.id === uid)!.fullName} at ${site.name}. Not a real device event.`);
    return rec;
  });
}

export async function simulateCheckOut(recordId: string): Promise<AttendanceRecord> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const rec = db.attendance.find((r) => r.id === recordId);
    if (!rec) throw notFound('Attendance record', recordId);
    if (rec.checkOutAt) throw conflict('This record already has a check-out.');
    if (rec.verificationStatus !== 'VERIFIED') throw conflict('Only verified check-ins can be checked out.');
    const now = Date.now();
    const out = Math.max(now, new Date(rec.checkInAt).getTime() + MS_MIN);
    rec.checkOutAt = new Date(out).toISOString();
    rec.checkOutLocation = rec.checkInLocation as GeoPoint;
    rec.checkOutVerified = true;
    rec.syncedAt = rec.checkOutAt;
    audit(db, actor, 'DEMO_CHECKOUT_SIMULATED', 'SYSTEM', rec.id, { checkOutAt: null }, { checkOutAt: rec.checkOutAt }, `Demo check-out simulated for record ${rec.id}. Not a real device event.`);
    return rec;
  });
}

/* ---------- preferences & reset ---------- */
export async function getPreferences(): Promise<AppPreferences> {
  await delay(0);
  return read((db) => db.prefs);
}

export async function updatePreferences(patch: Partial<AppPreferences> & { simulation?: Partial<AppPreferences['simulation']> }): Promise<AppPreferences> {
  await delay(0);
  const db = loadDb();
  if (patch.pageSize !== undefined && ![5, 10, 20, 50].includes(patch.pageSize)) throw invalid('Page size must be 5, 10, 20 or 50.');
  if (patch.simulation?.intervalSec !== undefined && (patch.simulation.intervalSec < 2 || patch.simulation.intervalSec > 60)) throw invalid('Simulation interval must be 2 to 60 seconds.');
  if (patch.pageSize) db.prefs.pageSize = patch.pageSize;
  if (patch.simulation) db.prefs.simulation = { ...db.prefs.simulation, ...patch.simulation };
  persist();
  return db.prefs;
}

/** Wipe all demo changes and re-seed. The audit history is also restored to the seed state. */
export async function resetDemoData(): Promise<{ seededAt: string }> {
  await delay();
  const db = resetDb();
  return { seededAt: db.meta.seededAt };
}

export type { DbState };
