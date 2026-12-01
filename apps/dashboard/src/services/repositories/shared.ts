import type { DbState, StoredWindow } from '@/types/db';
import type { AttendanceRecord, ReportWindow, Site } from '@/types/models';
import type { AttendanceRow, SiteRow, WindowRow } from '@/types/api';
import { attendanceStatusOf, computeWorkedHours, deriveManpower, haversineMeters } from '@/utils/calc';
import { MS_DAY, MS_MIN, shiftWindowsBetween } from '@/utils/time';
import { audit, nextId } from '../mock/db';

export const nameOf = (db: DbState, id: string | null | undefined) => (id ? db.users.find((u) => u.id === id)?.fullName ?? id : '');
export const isWorkerId = (db: DbState, id: string) => db.userRoles.some((r) => r.userId === id && db.roles.find((x) => x.id === r.roleId)?.name === 'WORKER');
export const workerIdsAt = (db: DbState, siteId: string) =>
  db.assignments.filter((a) => a.siteId === siteId && !a.unassignedAt && isWorkerId(db, a.userId)).map((a) => a.userId);

export function toSiteRow(db: DbState, s: Site): SiteRow {
  return { ...s, assignedWorkerCount: workerIdsAt(db, s.id).length, createdByName: nameOf(db, s.createdBy) };
}

export function toAttendanceRow(db: DbState, r: AttendanceRecord): AttendanceRow {
  const site = db.sites.find((s) => s.id === r.siteId);
  const res = computeWorkedHours(r, site?.shift.regularHoursPerShift ?? 8);
  const note = res.counted ? 'Verified check-in and check-out' : res.reason === 'MISSING_CHECKOUT' ? 'No check-out recorded: hours not counted' : 'Not fully verified: hours not counted';
  return {
    ...r, workerName: nameOf(db, r.userId), siteName: site?.name ?? r.siteId, hours: res.hours, overtime: res.overtime, hoursCounted: res.counted, hoursNote: note,
    status: attendanceStatusOf(r), distanceFromCentreM: site ? Math.round(haversineMeters(r.checkInLocation, site.geofence)) : 0,
  };
}

export function windowState(w: StoredWindow, now = Date.now()): ReportWindow['state'] {
  if (w.reportId) return 'SUBMITTED';
  if (w.missedAt) return 'MISSED';
  if (new Date(w.windowStart).getTime() > now) return 'UPCOMING';
  return 'OPEN';
}

export function toWindowRow(db: DbState, w: StoredWindow, now = Date.now()): WindowRow {
  const site = db.sites.find((s) => s.id === w.siteId)!;
  const ids = deriveManpower(db.attendance, w.siteId, new Date(w.windowStart).getTime(), new Date(w.windowEnd).getTime(), now);
  const { missedAt: _m, missedEventId: _e, ...rest } = w;
  return {
    ...rest, state: windowState(w, now), siteName: site.name, derivedManpowerIds: ids, derivedManpower: ids.length,
    graceEndsAt: new Date(new Date(w.windowEnd).getTime() + site.shift.reportGraceMinutes * MS_MIN).toISOString(),
  };
}

/** Make sure every ACTIVE site has windows from (created or 7 days ago) up to the current one. */
export function ensureWindows(db: DbState, now = Date.now()): void {
  for (const site of db.sites) {
    if (site.status !== 'ACTIVE') continue;
    const from = Math.max(new Date(site.createdAt).getTime(), now - 7 * MS_DAY);
    for (const w of shiftWindowsBetween(site.shift, site.code, from, now + 1)) {
      if (db.windows.some((x) => x.siteId === site.id && x.shiftIdentifier === w.shiftIdentifier)) continue;
      db.windows.push({
        id: nextId(db, 'WIN'), siteId: site.id, shiftIdentifier: w.shiftIdentifier, windowStart: new Date(w.start).toISOString(), windowEnd: new Date(w.end).toISOString(),
        reportId: null, missedAt: null, missedEventId: null,
      });
    }
  }
}

/** Mark a window as missed and raise the flagged event. Returns the new event id. */
export function markWindowMissed(db: DbState, w: StoredWindow, at: number, source: 'AUTO' | 'DEMO', actor?: { id: string; name: string }): string {
  const site = db.sites.find((s) => s.id === w.siteId)!;
  w.missedAt = new Date(at).toISOString();
  const eventId = nextId(db, 'FE-EVT', 3);
  w.missedEventId = eventId;
  db.events.push({
    id: eventId, type: 'MISSED_REPORTING_WINDOW', workerId: null, siteId: w.siteId, vehicleId: null, occurredAt: w.missedAt, severity: 'HIGH',
    description: `No shift report was submitted for ${w.shiftIdentifier} at ${site.name} before the reporting window closed.${source === 'DEMO' ? ' (Deadline simulated from the dashboard.)' : ''}`,
    relatedEntityType: 'REPORT_WINDOW', relatedEntityId: w.id, reviewStatus: 'NEW', reviewNotes: [], reviewedBy: null, reviewedAt: null,
  });
  audit(db, actor ?? { id: 'SYSTEM', name: 'System' }, 'REPORT_WINDOW_MISSED', 'SHIFT_REPORT', w.id, { state: 'OPEN' }, { state: 'MISSED', eventId },
    `Reporting window ${w.shiftIdentifier} closed with no report${source === 'DEMO' ? ' (simulated)' : ''}.`);
  return eventId;
}

/** Real-time rule: any window whose end + grace has passed with no report becomes a missed-report alert. */
export function closeExpiredWindows(db: DbState, now = Date.now()): number {
  let n = 0;
  for (const w of db.windows) {
    if (w.reportId || w.missedAt) continue;
    const site = db.sites.find((s) => s.id === w.siteId);
    if (!site) continue;
    const graceEnd = new Date(w.windowEnd).getTime() + site.shift.reportGraceMinutes * MS_MIN;
    if (graceEnd <= now) {
      markWindowMissed(db, w, graceEnd, 'AUTO');
      n++;
    }
  }
  return n;
}
