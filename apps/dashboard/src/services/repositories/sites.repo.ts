import type { SiteCreateInput, SiteDetail, SiteInput, SiteQuery, SiteRow, SiteWorkerAssignment, Page2 } from '@/types/api';
import type { AuditLog, ShiftDefinition, Site } from '@/types/models';
import type { DbState } from '@/types/db';
import { validateGeofence } from '@/utils/calc';
import { parseHHmm, shiftsPerDay } from '@/utils/time';
import { audit, clone, conflict, delay, invalid, matches, nextId, notFound, paginate, read, requireActor, write } from '../mock/db';
import { applyAssignments } from './workers.repo';
import { ensureWindows, isWorkerId, nameOf, toSiteRow } from './shared';

const SHIFT_LENGTHS = [4, 6, 8, 12, 24];

function validateSiteInput(db: DbState, input: SiteInput, selfId?: string) {
  const errors: Record<string, string> = {};
  if (!input.name?.trim() || input.name.trim().length < 3) errors.name = 'Enter a site name of at least 3 characters.';
  if (db.sites.some((s) => s.id !== selfId && s.name.trim().toLowerCase() === input.name?.trim().toLowerCase())) errors.name = 'Another site already uses this name.';
  if (!input.locationLabel?.trim()) errors.locationLabel = 'Enter a location label (area, governorate).';
  const g = validateGeofence(input.geofence ?? {});
  if (g.length) errors.geofence = g.join(' ');
  const s = input.shift;
  if (!s || !SHIFT_LENGTHS.includes(s.shiftLengthHours)) errors.shiftLengthHours = `Shift length must be one of ${SHIFT_LENGTHS.join(', ')} hours.`;
  try { parseHHmm(s?.firstShiftStart ?? ''); } catch { errors.firstShiftStart = 'Use 24-hour HH:mm, for example 06:00.'; }
  if (!(s?.regularHoursPerShift > 0) || s.regularHoursPerShift > (s?.shiftLengthHours ?? 24)) errors.regularHoursPerShift = 'Regular hours must be above 0 and no longer than the shift.';
  if (!(s?.reportGraceMinutes >= 0 && s.reportGraceMinutes <= 240)) errors.reportGraceMinutes = 'Grace period must be 0 to 240 minutes.';
  if (!(s?.lateToleranceMinutes >= 0 && s.lateToleranceMinutes <= 120)) errors.lateToleranceMinutes = 'Late tolerance must be 0 to 120 minutes.';
  if (Object.keys(errors).length) throw invalid('Site details are not valid.', errors);
}

function makeCode(db: DbState, name: string): string {
  const base = (name.match(/[A-Za-z]+/g) ?? ['SITE']).map((w) => w[0].toUpperCase()).join('').slice(0, 4).padEnd(3, 'X');
  let code = base;
  let i = 2;
  while (db.sites.some((s) => s.code === code)) code = `${base}${i++}`;
  return code;
}

const geoKey = (g: Site['geofence']) => `${g.lat.toFixed(6)}|${g.lng.toFixed(6)}|${g.radiusMeters}`;
const shiftSnapshot = (s: ShiftDefinition) => ({ shiftLengthHours: s.shiftLengthHours, firstShiftStart: s.firstShiftStart, regularHoursPerShift: s.regularHoursPerShift, reportGraceMinutes: s.reportGraceMinutes, lateToleranceMinutes: s.lateToleranceMinutes });

function checkWorkers(db: DbState, workers: SiteWorkerAssignment[], shiftLengthHours: number) {
  const seen = new Set<string>();
  const letters = shiftsPerDay({ shiftLengthHours });
  for (const w of workers) {
    if (!isWorkerId(db, w.userId)) throw invalid(`"${w.userId}" is not a registered worker.`);
    const u = db.users.find((x) => x.id === w.userId)!;
    if (!u.isActive) throw invalid(`${u.fullName} is deactivated and cannot be assigned.`);
    if (seen.has(w.userId)) throw invalid(`${u.fullName} was selected twice.`);
    seen.add(w.userId);
    const idx = w.shiftGroup.charCodeAt(0) - 65;
    if (!/^[A-Z]$/.test(w.shiftGroup) || idx >= letters) throw invalid(`Shift group "${w.shiftGroup}" does not exist for a ${shiftLengthHours}-hour shift (valid: ${Array.from({ length: letters }, (_, i) => String.fromCharCode(65 + i)).join(', ')}).`);
  }
}

export async function listSites(q: SiteQuery = {}): Promise<Page2<SiteRow>> {
  await delay();
  return read((db) => {
    let rows = db.sites.map((s) => toSiteRow(db, s));
    if (q.status) rows = rows.filter((r) => r.status === q.status);
    rows = rows.filter((r) => matches([r.name, r.id, r.code, r.locationLabel, r.createdByName], q.search));
    rows.sort((a, b) => a.id.localeCompare(b.id));
    return paginate(rows, q.page, q.pageSize);
  });
}

export async function listAllSites(): Promise<SiteRow[]> {
  await delay(0);
  return read((db) => db.sites.map((s) => toSiteRow(db, s)).sort((a, b) => a.id.localeCompare(b.id)));
}

export async function getSite(id: string): Promise<SiteDetail> {
  await delay();
  return read((db) => {
    const s = db.sites.find((x) => x.id === id);
    if (!s) throw notFound('Site', id);
    const assignments = db.assignments.filter((a) => a.siteId === id && !a.unassignedAt).map((a) => ({ ...a, workerName: nameOf(db, a.userId) }));
    return { ...toSiteRow(db, s), assignments };
  });
}

export async function createSite(input: SiteCreateInput): Promise<SiteRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    validateSiteInput(db, input);
    checkWorkers(db, input.workers ?? [], input.shift.shiftLengthHours);
    const id = nextId(db, 'SITE', 2);
    const now = new Date().toISOString();
    const site: Site = {
      id, code: makeCode(db, input.name), name: input.name.trim(), locationLabel: input.locationLabel.trim(), description: (input.description ?? '').trim(),
      geofence: { lat: +input.geofence.lat.toFixed(6), lng: +input.geofence.lng.toFixed(6), radiusMeters: Math.round(input.geofence.radiusMeters) }, status: 'ACTIVE',
      createdBy: actor.id, createdAt: now, updatedAt: now, shift: { id: `SHIFT-${id.slice(5)}`, siteId: id, ...input.shift },
    };
    db.sites.push(site);
    audit(db, actor, 'SITE_CREATED', 'SITE', id, null, { name: site.name, locationLabel: site.locationLabel, geofence: site.geofence, status: site.status }, `Site "${site.name}" created with a ${site.geofence.radiusMeters} m geofence.`);
    audit(db, actor, 'SHIFT_DEFINITION_CHANGED', 'SHIFT_DEFINITION', site.shift.id, null, shiftSnapshot(site.shift), `Shift definition configured for ${site.name}.`);
    for (const w of input.workers ?? []) applyAssignments(db, actor, w.userId, [{ siteId: id, shiftGroup: w.shiftGroup }], id);
    ensureWindows(db);
    return toSiteRow(db, site);
  });
}

export async function updateSite(id: string, input: SiteInput): Promise<SiteRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const site = db.sites.find((s) => s.id === id);
    if (!site) throw notFound('Site', id);
    validateSiteInput(db, input, id);
    const beforeInfo = { name: site.name, locationLabel: site.locationLabel, description: site.description };
    const beforeGeo = clone(site.geofence);
    const beforeShift = shiftSnapshot(site.shift);
    site.name = input.name.trim();
    site.locationLabel = input.locationLabel.trim();
    site.description = (input.description ?? '').trim();
    site.geofence = { lat: +input.geofence.lat.toFixed(6), lng: +input.geofence.lng.toFixed(6), radiusMeters: Math.round(input.geofence.radiusMeters) };
    Object.assign(site.shift, input.shift);
    site.updatedAt = new Date().toISOString();
    const afterInfo = { name: site.name, locationLabel: site.locationLabel, description: site.description };
    if (JSON.stringify(beforeInfo) !== JSON.stringify(afterInfo)) audit(db, actor, 'SITE_UPDATED', 'SITE', id, beforeInfo, afterInfo, `Site "${site.name}" details updated.`);
    if (geoKey(beforeGeo) !== geoKey(site.geofence)) {
      audit(db, actor, 'GEOFENCE_CHANGED', 'GEOFENCE', id, beforeGeo, clone(site.geofence),
        `Geofence for ${site.name} changed from (${beforeGeo.lat.toFixed(5)}, ${beforeGeo.lng.toFixed(5)}) r=${beforeGeo.radiusMeters} m to (${site.geofence.lat.toFixed(5)}, ${site.geofence.lng.toFixed(5)}) r=${site.geofence.radiusMeters} m.`);
    }
    const afterShift = shiftSnapshot(site.shift);
    if (JSON.stringify(beforeShift) !== JSON.stringify(afterShift)) audit(db, actor, 'SHIFT_DEFINITION_CHANGED', 'SHIFT_DEFINITION', site.shift.id, beforeShift, afterShift, `Shift definition for ${site.name} changed.`);
    ensureWindows(db);
    return toSiteRow(db, site);
  });
}

export async function setSiteStatus(id: string, status: 'ACTIVE' | 'INACTIVE'): Promise<SiteRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const site = db.sites.find((s) => s.id === id);
    if (!site) throw notFound('Site', id);
    if (site.status === status) return toSiteRow(db, site);
    if (status === 'INACTIVE') {
      const present = db.attendance.filter((a) => a.siteId === id && a.verificationStatus === 'VERIFIED' && !a.checkOutAt && Date.now() - new Date(a.checkInAt).getTime() < 16 * 3_600_000);
      if (present.length) throw conflict(`${present.length} worker(s) are still checked in at ${site.name}. Wait for check-outs or review them first.`);
      const active = db.sessions.filter((s) => s.siteId === id && s.status === 'ACTIVE');
      if (active.length) throw conflict(`${active.length} vehicle session(s) started at ${site.name} are still active.`);
    }
    const prev = site.status;
    site.status = status;
    site.updatedAt = new Date().toISOString();
    audit(db, actor, status === 'ACTIVE' ? 'SITE_ACTIVATED' : 'SITE_DEACTIVATED', 'SITE', id, { status: prev }, { status }, `Site "${site.name}" ${status === 'ACTIVE' ? 'activated' : 'deactivated'}.`);
    ensureWindows(db);
    return toSiteRow(db, site);
  });
}

export async function getSiteAssignments(id: string) {
  await delay();
  return read((db) => {
    if (!db.sites.some((s) => s.id === id)) throw notFound('Site', id);
    return db.assignments.filter((a) => a.siteId === id && !a.unassignedAt).map((a) => ({ ...a, workerName: nameOf(db, a.userId) }));
  });
}

/** Replace the set of WORKERS assigned to a site. Leaders' assignments are untouched. */
export async function setSiteAssignments(id: string, workers: SiteWorkerAssignment[]): Promise<SiteDetail> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const site = db.sites.find((s) => s.id === id);
    if (!site) throw notFound('Site', id);
    checkWorkers(db, workers, site.shift.shiftLengthHours);
    const currentWorkers = db.assignments.filter((a) => a.siteId === id && !a.unassignedAt && isWorkerId(db, a.userId)).map((a) => a.userId);
    for (const uid of currentWorkers) {
      if (!workers.some((w) => w.userId === uid)) applyAssignments(db, actor, uid, [], id);
    }
    for (const w of workers) applyAssignments(db, actor, w.userId, [{ siteId: id, shiftGroup: w.shiftGroup }], id);
    site.updatedAt = new Date().toISOString();
    const assignments = db.assignments.filter((a) => a.siteId === id && !a.unassignedAt).map((a) => ({ ...a, workerName: nameOf(db, a.userId) }));
    return { ...toSiteRow(db, site), assignments };
  });
}

/** Site modification history = audit entries that concern the site, its geofence, shift definition, or its assignments. */
export async function getSiteHistory(id: string): Promise<AuditLog[]> {
  await delay();
  return read((db) => {
    const site = db.sites.find((s) => s.id === id);
    if (!site) throw notFound('Site', id);
    const asg = new Set(db.assignments.filter((a) => a.siteId === id).map((a) => a.id));
    return db.audit
      .filter((l) => ((l.entityType === 'SITE' || l.entityType === 'GEOFENCE') && l.entityId === id) || (l.entityType === 'SHIFT_DEFINITION' && l.entityId === site.shift.id) || (l.entityType === 'SITE_ASSIGNMENT' && asg.has(l.entityId)))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  });
}
