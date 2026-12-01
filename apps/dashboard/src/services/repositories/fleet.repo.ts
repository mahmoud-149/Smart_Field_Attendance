import type {
  EndSessionInput, EndSessionResult, InspectionInput, Page2, SessionQuery, StartSessionInput, VehicleDetail, VehicleInput, VehicleQuery, VehicleRow, VehicleSessionRow,
} from '@/types/api';
import type { Inspection, InspectionPhoto, MaintenanceAlert, TripPoint, Vehicle, VehicleSession, VehicleStatus } from '@/types/models';
import type { DbState } from '@/types/db';
import { distanceDriven, validateGeofence } from '@/utils/calc';
import { audit, clone, conflict, delay, invalid, matches, nextId, notFound, paginate, read, requireActor, write } from '../mock/db';
import { nameOf } from './shared';

const REQUIRED_SLOTS = ['FRONT', 'REAR', 'LEFT', 'RIGHT', 'DASHBOARD'] as const;
export const normalizePlate = (p: string) => p.trim().toUpperCase().replace(/\s+/g, ' ');

function unresolved(db: DbState, vehicleId: string): MaintenanceAlert[] {
  return db.alerts.filter((a) => a.vehicleId === vehicleId && a.status !== 'RESOLVED');
}

export function toVehicleRow(db: DbState, v: Vehicle): VehicleRow {
  const open = unresolved(db, v.id);
  const lastInsp = db.inspections.filter((i) => i.vehicleId === v.id).sort((a, b) => b.performedAt.localeCompare(a.performedAt))[0];
  const latest = [...open].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  return {
    ...v, assignedDriverName: v.assignedDriverId ? nameOf(db, v.assignedDriverId) : null, currentSiteName: v.currentSiteId ? db.sites.find((s) => s.id === v.currentSiteId)?.name ?? null : null,
    lastInspectionAt: lastInsp?.performedAt ?? null, maintenanceStatus: latest ? latest.status : 'NONE', openAlerts: open.length,
  };
}

export function toSessionRow(db: DbState, s: VehicleSession): VehicleSessionRow {
  const v = db.vehicles.find((x) => x.id === s.vehicleId);
  const dist = s.endOdometerKm != null ? Math.round((s.endOdometerKm - s.startOdometerKm) * 100) / 100 : null;
  const dur = s.endedAt ? new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime() : Date.now() - new Date(s.startedAt).getTime();
  return { ...s, plateNumber: v?.plateNumber ?? s.vehicleId, driverName: nameOf(db, s.driverId), distanceKm: dist, durationMs: dur, siteName: s.siteId ? db.sites.find((x) => x.id === s.siteId)?.name ?? null : null };
}

function validateVehicle(db: DbState, input: VehicleInput, selfId?: string) {
  const errors: Record<string, string> = {};
  const plate = normalizePlate(input.plateNumber ?? '');
  if (plate.length < 4) errors.plateNumber = 'Enter the plate number.';
  const dup = db.vehicles.find((v) => v.id !== selfId && normalizePlate(v.plateNumber) === plate);
  if (dup) errors.plateNumber = `Plate ${plate} is already registered to ${dup.id}.`;
  if (!input.vehicleType?.trim()) errors.vehicleType = 'Vehicle type is required.';
  if (!input.make?.trim()) errors.make = 'Make is required.';
  if (!input.model?.trim()) errors.model = 'Model is required.';
  const yr = new Date().getFullYear();
  if (!Number.isInteger(input.year) || input.year < 1990 || input.year > yr + 1) errors.year = `Year must be between 1990 and ${yr + 1}.`;
  if (!Number.isFinite(input.odometerKm) || input.odometerKm < 0) errors.odometerKm = 'Odometer must be zero or more kilometres.';
  if (input.currentSiteId && !db.sites.some((s) => s.id === input.currentSiteId)) errors.currentSiteId = 'Choose an existing site.';
  if (Object.keys(errors).length) throw invalid('Vehicle details are not valid.', errors);
  return plate;
}

export async function listVehicles(q: VehicleQuery = {}): Promise<Page2<VehicleRow>> {
  await delay();
  return read((db) => {
    let rows = db.vehicles.map((v) => toVehicleRow(db, v));
    if (q.includeInactive === false) rows = rows.filter((v) => v.isActive);
    if (q.status) rows = rows.filter((v) => v.status === q.status);
    if (q.siteId) rows = rows.filter((v) => v.currentSiteId === q.siteId);
    rows = rows.filter((v) => matches([v.id, v.plateNumber, v.make, v.model, v.vehicleType, v.assignedDriverName, v.currentSiteName], q.search));
    rows.sort((a, b) => a.id.localeCompare(b.id));
    return paginate(rows, q.page, q.pageSize);
  });
}

export async function listAllVehicles(): Promise<VehicleRow[]> {
  await delay(0);
  return read((db) => db.vehicles.map((v) => toVehicleRow(db, v)).sort((a, b) => a.id.localeCompare(b.id)));
}

export async function getVehicle(id: string): Promise<VehicleDetail> {
  await delay();
  return read((db) => {
    const v = db.vehicles.find((x) => x.id === id);
    if (!v) throw notFound('Vehicle', id);
    const sessions = db.sessions.filter((s) => s.vehicleId === id).map((s) => toSessionRow(db, s)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const byDriver = new Map<string, { driverId: string; driverName: string; sessions: number; lastUsedAt: string }>();
    for (const s of sessions) {
      const cur = byDriver.get(s.driverId);
      if (!cur) byDriver.set(s.driverId, { driverId: s.driverId, driverName: s.driverName, sessions: 1, lastUsedAt: s.startedAt });
      else { cur.sessions++; if (s.startedAt > cur.lastUsedAt) cur.lastUsedAt = s.startedAt; }
    }
    return {
      ...toVehicleRow(db, v), sessions, driverHistory: [...byDriver.values()].sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt)),
      inspections: db.inspections.filter((i) => i.vehicleId === id).sort((a, b) => b.performedAt.localeCompare(a.performedAt)),
      alerts: db.alerts.filter((a) => a.vehicleId === id).sort((a, b) => b.reportedAt.localeCompare(a.reportedAt)),
    };
  });
}

export async function createVehicle(input: VehicleInput): Promise<VehicleRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const plate = validateVehicle(db, input);
    const v: Vehicle = {
      id: nextId(db, 'VEH', 2), plateNumber: plate, vehicleType: input.vehicleType.trim(), make: input.make.trim(), model: input.model.trim(), year: input.year, status: 'AVAILABLE',
      currentSiteId: input.currentSiteId, assignedDriverId: null, odometerKm: input.odometerKm, fuelLevel: input.fuelLevel, lastKnownLocation: null, isActive: true, createdAt: new Date().toISOString(),
    };
    db.vehicles.push(v);
    audit(db, actor, 'VEHICLE_CREATED', 'VEHICLE', v.id, null, { plate: v.plateNumber, make: v.make, model: v.model, year: v.year }, `Vehicle ${v.plateNumber} (${v.make} ${v.model}) added to the fleet.`);
    return toVehicleRow(db, v);
  });
}

function latestOdometer(db: DbState, vehicleId: string): number {
  const v = db.vehicles.find((x) => x.id === vehicleId)!;
  return Math.max(v.odometerKm, ...db.inspections.filter((i) => i.vehicleId === vehicleId).map((i) => i.odometerKm));
}

export async function updateVehicle(id: string, input: VehicleInput): Promise<VehicleRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const v = db.vehicles.find((x) => x.id === id);
    if (!v) throw notFound('Vehicle', id);
    const plate = validateVehicle(db, input, id);
    const sessionOdo = Math.max(0, ...db.sessions.filter((s) => s.vehicleId === id).flatMap((s) => [s.startOdometerKm, s.endOdometerKm ?? 0]));
    if (input.odometerKm < sessionOdo) throw invalid('Odometer cannot be lower than a reading already recorded in a session.', { odometerKm: `Must be at least ${sessionOdo} km (highest recorded reading).` });
    const prev = { plate: v.plateNumber, make: v.make, model: v.model, year: v.year, vehicleType: v.vehicleType, odometerKm: v.odometerKm, fuelLevel: v.fuelLevel, currentSiteId: v.currentSiteId };
    Object.assign(v, { plateNumber: plate, vehicleType: input.vehicleType.trim(), make: input.make.trim(), model: input.model.trim(), year: input.year, odometerKm: input.odometerKm, fuelLevel: input.fuelLevel, currentSiteId: input.currentSiteId });
    const next = { plate: v.plateNumber, make: v.make, model: v.model, year: v.year, vehicleType: v.vehicleType, odometerKm: v.odometerKm, fuelLevel: v.fuelLevel, currentSiteId: v.currentSiteId };
    if (JSON.stringify(prev) !== JSON.stringify(next)) audit(db, actor, 'VEHICLE_UPDATED', 'VEHICLE', id, prev, next, `Vehicle ${v.plateNumber} details updated.`);
    return toVehicleRow(db, v);
  });
}

export async function setVehicleStatus(id: string, status: VehicleStatus): Promise<VehicleRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const v = db.vehicles.find((x) => x.id === id);
    if (!v) throw notFound('Vehicle', id);
    if (v.status === status) return toVehicleRow(db, v);
    const active = db.sessions.find((s) => s.vehicleId === id && s.status === 'ACTIVE');
    if (status === 'IN_USE') throw conflict('A vehicle becomes "In Use" only when a driver starts a session. Start a session instead.');
    if (active) throw conflict(`${v.plateNumber} is in use by ${nameOf(db, active.driverId)} (session ${active.id}). End the session first.`);
    if (!v.isActive && status !== 'OUT_OF_SERVICE') throw conflict('This vehicle is deactivated. Reactivate it first.');
    if (status === 'AVAILABLE') {
      const blocking = unresolved(db, id).filter((a) => a.priority === 'HIGH' || a.priority === 'CRITICAL');
      if (blocking.length) throw conflict(`${v.plateNumber} has ${blocking.length} unresolved high-priority maintenance alert(s) (${blocking.map((b) => b.id).join(', ')}). Resolve them before marking it available.`);
    }
    const prev = v.status;
    v.status = status;
    audit(db, actor, 'VEHICLE_STATUS_CHANGED', 'VEHICLE', id, { status: prev }, { status }, `Vehicle ${v.plateNumber} status changed from ${prev} to ${status}.`);
    return toVehicleRow(db, v);
  });
}

export async function setVehicleActive(id: string, isActive: boolean): Promise<VehicleRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const v = db.vehicles.find((x) => x.id === id);
    if (!v) throw notFound('Vehicle', id);
    if (v.isActive === isActive) return toVehicleRow(db, v);
    if (!isActive) {
      const active = db.sessions.find((s) => s.vehicleId === id && s.status === 'ACTIVE');
      if (active) throw conflict(`${v.plateNumber} has an active session (${active.id}). End it before deactivating the vehicle.`);
    }
    const prev = { isActive: v.isActive, status: v.status };
    v.isActive = isActive;
    if (!isActive) v.status = 'OUT_OF_SERVICE';
    audit(db, actor, isActive ? 'VEHICLE_REACTIVATED' : 'VEHICLE_DEACTIVATED', 'VEHICLE', id, prev, { isActive: v.isActive, status: v.status }, `Vehicle ${v.plateNumber} ${isActive ? 'reactivated (status stays Out of Service until set to Available)' : 'deactivated'}.`);
    return toVehicleRow(db, v);
  });
}

/* ---------------- sessions ---------------- */
export async function listSessions(q: SessionQuery = {}): Promise<Page2<VehicleSessionRow>> {
  await delay();
  return read((db) => {
    let rows = db.sessions.map((s) => toSessionRow(db, s));
    rows = rows.filter((s) => (!q.vehicleId || s.vehicleId === q.vehicleId) && (!q.driverId || s.driverId === q.driverId) && (!q.status || s.status === q.status));
    rows = rows.filter((s) => matches([s.id, s.plateNumber, s.driverName, s.siteName], q.search));
    rows.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return paginate(rows, q.page, q.pageSize);
  });
}

export async function getSession(id: string): Promise<VehicleSessionRow> {
  await delay();
  return read((db) => {
    const s = db.sessions.find((x) => x.id === id);
    if (!s) throw notFound('Vehicle session', id);
    return toSessionRow(db, s);
  });
}

export async function getSessionInspections(id: string): Promise<Inspection[]> {
  await delay();
  return read((db) => {
    if (!db.sessions.some((s) => s.id === id)) throw notFound('Vehicle session', id);
    return db.inspections.filter((i) => i.sessionId === id).sort((a, b) => a.performedAt.localeCompare(b.performedAt));
  });
}

export async function getSessionTrips(id: string): Promise<TripPoint[]> {
  await delay();
  return read((db) => {
    if (!db.sessions.some((s) => s.id === id)) throw notFound('Vehicle session', id);
    return db.tripPoints.filter((t) => t.sessionId === id).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  });
}

export async function listInspections(q: { vehicleId?: string; type?: 'PRE_TRIP' | 'POST_TRIP'; withIssues?: boolean } = {}): Promise<(Inspection & { plateNumber: string; driverName: string })[]> {
  await delay();
  return read((db) =>
    db.inspections
      .filter((i) => (!q.vehicleId || i.vehicleId === q.vehicleId) && (!q.type || i.type === q.type) && (!q.withIssues || i.reportedIssues.length > 0 || !!i.issueDescription))
      .map((i) => {
        const s = db.sessions.find((x) => x.id === i.sessionId);
        return { ...i, plateNumber: db.vehicles.find((v) => v.id === i.vehicleId)?.plateNumber ?? i.vehicleId, driverName: s ? nameOf(db, s.driverId) : '' };
      })
      .sort((a, b) => b.performedAt.localeCompare(a.performedAt)),
  );
}

function checkPreTrip(vehicle: Vehicle, p: InspectionInput) {
  const errors: Record<string, string> = {};
  const slots = new Set((p.photos ?? []).filter((x) => x.fileName?.trim()).map((x) => x.slot));
  const missing = REQUIRED_SLOTS.filter((s) => !slots.has(s));
  if (missing.length) errors.photos = `Missing photo(s): ${missing.map((m) => m.toLowerCase()).join(', ')}. Four exterior photos and one dashboard photo are required.`;
  if (!Number.isFinite(p.odometerKm) || p.odometerKm < vehicle.odometerKm) errors.odometerKm = `Odometer must be at least the last recorded reading (${vehicle.odometerKm} km).`;
  if (!p.fuelLevel) errors.fuelLevel = 'Select the fuel level.';
  if (typeof p.warningLightsOn !== 'boolean') errors.warningLightsOn = 'Confirm whether any warning light is on.';
  if (typeof p.existingDamage !== 'boolean') errors.existingDamage = 'Confirm whether the vehicle has existing damage.';
  if ((p.warningLightsOn || p.existingDamage) && (p.issueDescription ?? '').trim().length < 5) errors.issueDescription = 'Describe the warning light or damage you are reporting.';
  return errors;
}

function photosFor(db: DbState, inspectionId: string, list: { slot: InspectionPhoto['slot']; fileName: string }[]): InspectionPhoto[] {
  // Mock mode keeps file names only: no binary image is stored, and the UI labels these as placeholders.
  return list.map((p) => ({ id: nextId(db, 'IPH'), inspectionId, slot: p.slot, fileName: p.fileName.trim(), url: null, placeholder: true }));
}

export async function startSession(input: StartSessionInput): Promise<VehicleSessionRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const v = db.vehicles.find((x) => x.id === input.vehicleId);
    if (!v) throw notFound('Vehicle', input.vehicleId);
    const driver = db.users.find((u) => u.id === input.driverId);
    if (!driver) throw invalid('Choose a driver.', { driverId: 'Driver not found.' });
    const driverRoles = db.userRoles.filter((r) => r.userId === driver.id).map((r) => db.roles.find((x) => x.id === r.roleId)?.name);
    if (!driverRoles.includes('DRIVER')) throw invalid(`${driver.fullName} is not registered as a driver.`, { driverId: 'This worker does not hold the driver role.' });
    if (!driver.isActive) throw invalid(`${driver.fullName} is deactivated.`, { driverId: 'Driver is deactivated.' });
    // Invalid-state guards (vehicle custody)
    const active = db.sessions.find((s) => s.vehicleId === v.id && s.status === 'ACTIVE');
    if (active) throw conflict(`${v.plateNumber} is already claimed by ${nameOf(db, active.driverId)} (session ${active.id}). It must be released first.`);
    if (!v.isActive) throw conflict(`${v.plateNumber} is deactivated.`);
    if (v.status !== 'AVAILABLE') throw conflict(`${v.plateNumber} is ${v.status.replace(/_/g, ' ').toLowerCase()} and cannot be claimed.`);
    const driverActive = db.sessions.find((s) => s.driverId === driver.id && s.status === 'ACTIVE');
    if (driverActive) throw conflict(`${driver.fullName} already holds vehicle ${driverActive.vehicleId} (session ${driverActive.id}). Release it before claiming another.`);
    const geo = validateGeofence({ ...input.startLocation, radiusMeters: 1 });
    if (geo.length) throw invalid('Start location is not valid.', { startLocation: geo.join(' ') });
    const errors = checkPreTrip(v, input.preTrip);
    if (Object.keys(errors).length) throw invalid('The pre-trip inspection is incomplete.', errors);

    const now = new Date().toISOString();
    const sid = nextId(db, 'VS');
    const session: VehicleSession = {
      id: sid, vehicleId: v.id, driverId: driver.id, siteId: input.siteId ?? v.currentSiteId, startedAt: now, endedAt: null, startLocation: input.startLocation, endLocation: null,
      startOdometerKm: input.preTrip.odometerKm, endOdometerKm: null, status: 'ACTIVE', origin: 'DASHBOARD_DEMO',
    };
    db.sessions.push(session);
    const insId = nextId(db, 'INS');
    db.inspections.push({
      id: insId, sessionId: sid, vehicleId: v.id, type: 'PRE_TRIP', performedAt: now, odometerKm: input.preTrip.odometerKm, fuelLevel: input.preTrip.fuelLevel, warningLightsOn: input.preTrip.warningLightsOn,
      existingDamage: input.preTrip.existingDamage, issueDescription: input.preTrip.issueDescription?.trim() || null, damageChecklist: [], reportedIssues: [], photos: photosFor(db, insId, input.preTrip.photos),
    });
    db.tripPoints.push({ id: nextId(db, 'TP', 5), sessionId: sid, recordedAt: now, lat: input.startLocation.lat, lng: input.startLocation.lng, speedKmh: 0 });
    v.status = 'IN_USE';
    v.assignedDriverId = driver.id;
    v.odometerKm = input.preTrip.odometerKm;
    v.fuelLevel = input.preTrip.fuelLevel;
    v.lastKnownLocation = { ...input.startLocation, at: now };
    audit(db, actor, 'SESSION_STARTED', 'SESSION', sid, null, { vehicleId: v.id, driverId: driver.id, startOdometerKm: session.startOdometerKm }, `${driver.fullName} claimed ${v.plateNumber} (session ${sid}).`);
    return toSessionRow(db, session);
  });
}

export async function endSession(input: EndSessionInput): Promise<EndSessionResult> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const s = db.sessions.find((x) => x.id === input.sessionId);
    if (!s) throw notFound('Vehicle session', input.sessionId);
    if (s.status !== 'ACTIVE') throw conflict(`Session ${s.id} is already ${s.status.toLowerCase()}.`);
    const v = db.vehicles.find((x) => x.id === s.vehicleId)!;
    let km: number;
    try { km = distanceDriven(s.startOdometerKm, input.finalOdometerKm); } catch (e) { throw invalid((e as Error).message, { finalOdometerKm: (e as Error).message }); }
    const errors: Record<string, string> = {};
    if (!input.dashboardPhotoFileName?.trim()) errors.dashboardPhoto = 'Attach the final dashboard photo.';
    if (!input.fuelLevel) errors.fuelLevel = 'Select the fuel level.';
    const geo = validateGeofence({ ...input.endLocation, radiusMeters: 1 });
    if (geo.length) errors.endLocation = geo.join(' ');
    const issues = (input.reportedIssues ?? []).map((x) => x.trim()).filter(Boolean);
    const damaged = (input.damageChecklist ?? []).filter((d) => d.damaged);
    if (damaged.length && issues.length === 0) errors.reportedIssues = 'Damage is ticked on the checklist: describe the issue so maintenance can act on it.';
    if (issues.length && !input.issueCategory) errors.issueCategory = 'Choose the category of the reported problem.';
    if (Object.keys(errors).length) throw invalid('The post-trip inspection is incomplete.', errors);

    const now = new Date().toISOString();
    const insId = nextId(db, 'INS');
    const inspection: Inspection = {
      id: insId, sessionId: s.id, vehicleId: v.id, type: 'POST_TRIP', performedAt: now, odometerKm: input.finalOdometerKm, fuelLevel: input.fuelLevel, warningLightsOn: null, existingDamage: null,
      issueDescription: issues.join(' ') || null, damageChecklist: input.damageChecklist ?? [], reportedIssues: issues, photos: photosFor(db, insId, [{ slot: 'DASHBOARD', fileName: input.dashboardPhotoFileName }]),
    };
    db.inspections.push(inspection);
    s.endedAt = now;
    s.endLocation = input.endLocation;
    s.endOdometerKm = input.finalOdometerKm;
    s.status = 'COMPLETED';
    // Tracking stops here: the session is no longer ACTIVE so no more trip points are recorded for it.
    db.tripPoints.push({ id: nextId(db, 'TP', 5), sessionId: s.id, recordedAt: now, lat: input.endLocation.lat, lng: input.endLocation.lng, speedKmh: 0 });
    v.odometerKm = input.finalOdometerKm;
    v.fuelLevel = input.fuelLevel;
    v.assignedDriverId = null;
    v.status = 'AVAILABLE';
    v.lastKnownLocation = { ...input.endLocation, at: now };
    audit(db, actor, 'SESSION_ENDED', 'SESSION', s.id, { status: 'ACTIVE' }, { status: 'COMPLETED', distanceKm: km, endOdometerKm: input.finalOdometerKm }, `${v.plateNumber} released after ${km} km (session ${s.id}).`);

    let alert: MaintenanceAlert | null = null;
    if (issues.length) {
      const priority = input.issuePriority ?? 'MEDIUM';
      alert = {
        id: nextId(db, 'MA', 3), vehicleId: v.id, reportedBy: s.driverId, category: input.issueCategory!, description: issues.join(' '), reportedAt: now, priority, status: 'OPEN',
        inspectionId: insId, resolutionDetails: null, resolvedAt: null, updatedAt: now,
      };
      db.alerts.push(alert);
      audit(db, actor, 'MAINTENANCE_ALERT_CREATED', 'MAINTENANCE_ALERT', alert.id, null, { vehicleId: v.id, category: alert.category, priority }, `Maintenance alert ${alert.id} raised for ${v.plateNumber} from post-trip inspection ${insId}.`);
      db.events.push({
        id: nextId(db, 'FE-EVT', 3), type: 'REPORTED_VEHICLE_FAULT', workerId: s.driverId, siteId: null, vehicleId: v.id, occurredAt: now, severity: priority,
        description: `${v.plateNumber}: ${alert.description}`, reviewStatus: 'NEW', relatedEntityType: 'MAINTENANCE_ALERT', relatedEntityId: alert.id, reviewNotes: [], reviewedBy: null, reviewedAt: null,
      });
      if (priority === 'CRITICAL') {
        // Safety first: a critical fault takes the vehicle out of the pool until an administrator clears it.
        v.status = 'UNDER_MAINTENANCE';
        audit(db, actor, 'VEHICLE_STATUS_CHANGED', 'VEHICLE', v.id, { status: 'AVAILABLE' }, { status: 'UNDER_MAINTENANCE' }, `${v.plateNumber} withheld from service automatically because of a critical fault.`);
      }
    }
    return { session: toSessionRow(db, s), inspection: clone(inspection), alert: alert ? clone(alert) : null, distanceKm: km };
  });
}
