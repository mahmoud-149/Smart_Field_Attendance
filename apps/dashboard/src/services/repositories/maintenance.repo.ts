import type { MaintenanceCreateInput, MaintenanceQuery, MaintenanceRow, MaintenanceStatusInput, MaintenanceStatusResult, Page2 } from '@/types/api';
import type { MaintenanceAlert, MaintenanceStatus } from '@/types/models';
import type { DbState } from '@/types/db';
import { audit, conflict, delay, invalid, matches, nextId, notFound, paginate, read, requireActor, write } from '../mock/db';
import { nameOf } from './shared';

const ORDER: MaintenanceStatus[] = ['OPEN', 'UNDER_REVIEW', 'IN_PROGRESS', 'RESOLVED'];
const CATEGORIES = ['ENGINE_PROBLEM', 'TIRE_DAMAGE', 'BRAKE_PROBLEM', 'WARNING_LIGHT', 'MECHANICAL_ISSUE', 'OTHER'];
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function toRow(db: DbState, a: MaintenanceAlert): MaintenanceRow {
  return { ...a, plateNumber: db.vehicles.find((v) => v.id === a.vehicleId)?.plateNumber ?? a.vehicleId, reportedByName: nameOf(db, a.reportedBy) };
}

export async function listMaintenance(q: MaintenanceQuery = {}): Promise<Page2<MaintenanceRow>> {
  await delay();
  return read((db) => {
    let rows = db.alerts.map((a) => toRow(db, a));
    rows = rows.filter((r) => (!q.vehicleId || r.vehicleId === q.vehicleId) && (!q.status || r.status === q.status) && (!q.priority || r.priority === q.priority) && (!q.category || r.category === q.category));
    rows = rows.filter((r) => matches([r.id, r.plateNumber, r.reportedByName, r.description, r.category], q.search));
    const rank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 } as const;
    rows.sort((a, b) => Number(a.status === 'RESOLVED') - Number(b.status === 'RESOLVED') || rank[a.priority] - rank[b.priority] || b.reportedAt.localeCompare(a.reportedAt));
    return paginate(rows, q.page, q.pageSize);
  });
}

export async function getMaintenance(id: string): Promise<MaintenanceRow> {
  await delay();
  return read((db) => {
    const a = db.alerts.find((x) => x.id === id);
    if (!a) throw notFound('Maintenance alert', id);
    return toRow(db, a);
  });
}

/** Manual alert raised from the dashboard (e.g. a fault reported by phone). Post-trip alerts are created by endSession. */
export async function createMaintenance(input: MaintenanceCreateInput): Promise<MaintenanceRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const v = db.vehicles.find((x) => x.id === input.vehicleId);
    if (!v) throw invalid('Choose a vehicle.', { vehicleId: 'Vehicle not found.' });
    const errors: Record<string, string> = {};
    if (!CATEGORIES.includes(input.category)) errors.category = 'Choose a category.';
    if (!PRIORITIES.includes(input.priority)) errors.priority = 'Choose a priority.';
    if (!input.description?.trim() || input.description.trim().length < 10) errors.description = 'Describe the problem (at least 10 characters).';
    if (input.inspectionId && !db.inspections.some((i) => i.id === input.inspectionId)) errors.inspectionId = 'Inspection not found.';
    if (Object.keys(errors).length) throw invalid('The alert is not valid.', errors);
    const now = new Date().toISOString();
    const a: MaintenanceAlert = {
      id: nextId(db, 'MA', 3), vehicleId: v.id, reportedBy: actor.id, category: input.category, description: input.description.trim(), reportedAt: now, priority: input.priority, status: 'OPEN',
      inspectionId: input.inspectionId ?? null, resolutionDetails: null, resolvedAt: null, updatedAt: now,
    };
    db.alerts.push(a);
    audit(db, actor, 'MAINTENANCE_ALERT_CREATED', 'MAINTENANCE_ALERT', a.id, null, { vehicleId: v.id, category: a.category, priority: a.priority }, `Maintenance alert ${a.id} raised manually for ${v.plateNumber}.`);
    db.events.push({
      id: nextId(db, 'FE-EVT', 3), type: 'REPORTED_VEHICLE_FAULT', workerId: null, siteId: null, vehicleId: v.id, occurredAt: now, severity: a.priority, description: `${v.plateNumber}: ${a.description}`, reviewStatus: 'NEW',
      relatedEntityType: 'MAINTENANCE_ALERT', relatedEntityId: a.id, reviewNotes: [], reviewedBy: null, reviewedAt: null,
    });
    return toRow(db, a);
  });
}

export async function updateMaintenanceStatus(id: string, input: MaintenanceStatusInput): Promise<MaintenanceStatusResult> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const a = db.alerts.find((x) => x.id === id);
    if (!a) throw notFound('Maintenance alert', id);
    if (!ORDER.includes(input.status)) throw invalid('Unknown status.');
    if (a.status === 'RESOLVED') throw conflict('A resolved alert cannot be reopened. Raise a new alert if the fault returns.');
    if (ORDER.indexOf(input.status) < ORDER.indexOf(a.status)) throw conflict(`Cannot move an alert back from ${a.status.replace('_', ' ')} to ${input.status.replace('_', ' ')}.`);
    if (input.status === a.status) throw conflict(`The alert is already ${a.status.replace('_', ' ').toLowerCase()}.`);
    if (input.status === 'RESOLVED' && (input.resolutionDetails ?? '').trim().length < 5) throw invalid('Record how the problem was resolved.', { resolutionDetails: 'Enter the resolution details (at least 5 characters).' });

    const prev = { status: a.status, resolutionDetails: a.resolutionDetails };
    a.status = input.status;
    a.updatedAt = new Date().toISOString();
    if (input.status === 'RESOLVED') { a.resolutionDetails = input.resolutionDetails!.trim(); a.resolvedAt = a.updatedAt; }
    audit(db, actor, 'MAINTENANCE_STATUS_CHANGED', 'MAINTENANCE_ALERT', id, prev, { status: a.status, resolutionDetails: a.resolutionDetails }, `Maintenance alert ${id} moved from ${prev.status.replace('_', ' ').toLowerCase()} to ${a.status.replace('_', ' ').toLowerCase()}.`);

    // Vehicle effects
    const v = db.vehicles.find((x) => x.id === a.vehicleId)!;
    let change: MaintenanceStatusResult['vehicleStatusChange'] = null;
    let note: string | null = null;
    const setVehicle = (to: typeof v.status, why: string) => {
      const from = v.status;
      v.status = to;
      audit(db, actor, 'VEHICLE_STATUS_CHANGED', 'VEHICLE', v.id, { status: from }, { status: to }, `${v.plateNumber}: ${why}`);
      change = { vehicleId: v.id, from, to };
    };
    if ((a.status === 'IN_PROGRESS' || (a.status === 'UNDER_REVIEW' && (a.priority === 'HIGH' || a.priority === 'CRITICAL'))) && v.status === 'AVAILABLE') {
      setVehicle('UNDER_MAINTENANCE', `moved to Under Maintenance while alert ${id} is ${a.status.replace('_', ' ').toLowerCase()}.`);
    } else if ((a.status === 'IN_PROGRESS' || a.status === 'UNDER_REVIEW') && v.status === 'IN_USE') {
      note = `${v.plateNumber} is currently in use. Its status will not change until the driver releases it.`;
    }
    if (a.status === 'RESOLVED') {
      const others = db.alerts.filter((x) => x.vehicleId === v.id && x.id !== a.id && x.status !== 'RESOLVED');
      if (v.status === 'UNDER_MAINTENANCE' && others.length === 0) setVehicle('AVAILABLE', `returned to Available after alert ${id} was resolved.`);
      else if (v.status === 'UNDER_MAINTENANCE') note = `${v.plateNumber} stays under maintenance: ${others.length} other alert(s) are still unresolved.`;
      else if (v.status === 'OUT_OF_SERVICE') note = `${v.plateNumber} remains Out of Service. Set it to Available from Fleet Management once you are satisfied.`;
    }
    return { alert: toRow(db, a), vehicleStatusChange: change, note };
  });
}
