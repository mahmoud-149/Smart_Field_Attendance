import type { AssignmentInput, WorkerDetail, WorkerInput, WorkerQuery, WorkerRow, Page2 } from '@/types/api';
import type { EnrollmentStatus, RoleName, SiteAssignment, User } from '@/types/models';
import type { DbState } from '@/types/db';
import { audit, conflict, delay, invalid, matches, nextId, notFound, paginate, read, requireActor, write } from '../mock/db';
import { isWorkerId } from './shared';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function rowOf(db: DbState, u: User): WorkerRow {
  const active = db.assignments.filter((a) => a.userId === u.id && !a.unassignedAt);
  const roles = db.userRoles.filter((r) => r.userId === u.id).map((r) => db.roles.find((x) => x.id === r.roleId)!.name as RoleName);
  const emb = db.faceEmbeddings.find((f) => f.userId === u.id);
  const onSite = db.attendance.some((a) => a.userId === u.id && a.verificationStatus === 'VERIFIED' && !a.checkOutAt && Date.now() - new Date(a.checkInAt).getTime() < 16 * 3_600_000);
  const { passwordHash: _p, ...safe } = u;
  return {
    ...safe, roles, enrollmentStatus: (emb?.status ?? 'NOT_ENROLLED') as EnrollmentStatus,
    assignedSiteIds: active.map((a) => a.siteId), assignedSiteNames: active.map((a) => db.sites.find((s) => s.id === a.siteId)?.name ?? a.siteId),
    currentStatus: !u.isActive ? 'INACTIVE' : onSite ? 'ON_SITE' : 'OFF_SITE',
  };
}

function validateInput(db: DbState, input: WorkerInput, selfId?: string) {
  const errors: Record<string, string> = {};
  if (!input.fullName?.trim() || input.fullName.trim().length < 3) errors.fullName = 'Enter the worker\'s full name.';
  if (!input.employeeNumber?.trim()) errors.employeeNumber = 'Employee number is required.';
  if (!EMAIL_RE.test(input.email ?? '')) errors.email = 'Enter a valid email address.';
  if (!/^[+\d][\d\s-]{6,}$/.test(input.phone ?? '')) errors.phone = 'Enter a valid phone number.';
  if (!input.jobTitle?.trim()) errors.jobTitle = 'Job title is required.';
  if (!input.department?.trim()) errors.department = 'Department is required.';
  const dupEmp = db.users.find((u) => u.id !== selfId && u.employeeNumber.toLowerCase() === input.employeeNumber?.trim().toLowerCase());
  if (dupEmp) errors.employeeNumber = `Employee number ${dupEmp.employeeNumber} already belongs to ${dupEmp.fullName}.`;
  const dupMail = db.users.find((u) => u.id !== selfId && u.email.toLowerCase() === input.email?.trim().toLowerCase());
  if (dupMail) errors.email = `That email is already used by ${dupMail.fullName}.`;
  if (Object.keys(errors).length) throw invalid('Worker details are not valid.', errors);
}

export async function listWorkers(q: WorkerQuery = {}): Promise<Page2<WorkerRow>> {
  await delay();
  return read((db) => {
    let rows = db.users.filter((u) => isWorkerId(db, u.id)).map((u) => rowOf(db, u));
    if (q.active) rows = rows.filter((r) => (q.active === 'active' ? r.isActive : !r.isActive));
    if (q.siteId) rows = rows.filter((r) => r.assignedSiteIds.includes(q.siteId!));
    if (q.enrollment) rows = rows.filter((r) => r.enrollmentStatus === q.enrollment);
    if (q.department) rows = rows.filter((r) => r.department === q.department);
    rows = rows.filter((r) => matches([r.fullName, r.id, r.employeeNumber, r.phone, r.email, r.jobTitle, r.department], q.search));
    rows.sort((a, b) => a.id.localeCompare(b.id));
    return paginate(rows, q.page, q.pageSize);
  });
}

/** Lightweight list for pickers (all workers, no pagination). */
export async function listAllWorkers(): Promise<WorkerRow[]> {
  await delay(0);
  return read((db) => db.users.filter((u) => isWorkerId(db, u.id)).map((u) => rowOf(db, u)).sort((a, b) => a.id.localeCompare(b.id)));
}

export async function getWorker(id: string): Promise<WorkerDetail> {
  await delay();
  return read((db) => {
    const u = db.users.find((x) => x.id === id && isWorkerId(db, x.id));
    if (!u) throw notFound('Worker', id);
    return { ...rowOf(db, u), assignments: db.assignments.filter((a) => a.userId === id && !a.unassignedAt) };
  });
}

export async function createWorker(input: WorkerInput): Promise<WorkerRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    validateInput(db, input);
    const n = db.users.filter((u) => u.id.startsWith('W-')).length;
    let seq = n + 1;
    while (db.users.some((u) => u.id === `W-${String(seq).padStart(3, '0')}`)) seq++;
    const id = `W-${String(seq).padStart(3, '0')}`;
    const user: User = {
      id, fullName: input.fullName.trim(), email: input.email.trim(), employeeNumber: input.employeeNumber.trim(), phone: input.phone.trim(), jobTitle: input.jobTitle.trim(),
      department: input.department.trim(), isActive: true, registeredAt: new Date().toISOString(), lastLoginAt: null,
    };
    db.users.push(user);
    const workerRole = db.roles.find((r) => r.name === 'WORKER')!;
    db.userRoles.push({ userId: id, roleId: workerRole.id });
    if (/driver/i.test(user.jobTitle)) db.userRoles.push({ userId: id, roleId: db.roles.find((r) => r.name === 'DRIVER')!.id });
    db.faceEmbeddings.push({ id: nextId(db, 'FE', 3), userId: id, status: 'NOT_ENROLLED', enrolledAt: null, modelVersion: null, qualityScore: null });
    audit(db, actor, 'WORKER_CREATED', 'WORKER', id, null, { fullName: user.fullName, employeeNumber: user.employeeNumber, jobTitle: user.jobTitle, department: user.department }, `Worker ${user.fullName} registered.`);
    return rowOf(db, user);
  });
}

export async function updateWorker(id: string, input: WorkerInput): Promise<WorkerRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const u = db.users.find((x) => x.id === id && isWorkerId(db, x.id));
    if (!u) throw notFound('Worker', id);
    validateInput(db, input, id);
    const prev = { fullName: u.fullName, employeeNumber: u.employeeNumber, phone: u.phone, email: u.email, jobTitle: u.jobTitle, department: u.department };
    Object.assign(u, { fullName: input.fullName.trim(), employeeNumber: input.employeeNumber.trim(), phone: input.phone.trim(), email: input.email.trim(), jobTitle: input.jobTitle.trim(), department: input.department.trim() });
    const next = { fullName: u.fullName, employeeNumber: u.employeeNumber, phone: u.phone, email: u.email, jobTitle: u.jobTitle, department: u.department };
    if (JSON.stringify(prev) !== JSON.stringify(next)) audit(db, actor, 'WORKER_UPDATED', 'WORKER', id, prev, next, `Worker ${u.fullName} details updated.`);
    return rowOf(db, u);
  });
}

export async function setWorkerStatus(id: string, isActive: boolean): Promise<WorkerRow> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const u = db.users.find((x) => x.id === id && isWorkerId(db, x.id));
    if (!u) throw notFound('Worker', id);
    if (u.isActive === isActive) return rowOf(db, u);
    if (!isActive) {
      const live = db.sessions.find((s) => s.driverId === id && s.status === 'ACTIVE');
      if (live) throw conflict(`${u.fullName} is currently driving vehicle ${live.vehicleId}. End that session before deactivating the worker.`);
    }
    u.isActive = isActive;
    audit(db, actor, isActive ? 'WORKER_ACTIVATED' : 'WORKER_DEACTIVATED', 'WORKER', id, { isActive: !isActive }, { isActive }, `Worker ${u.fullName} ${isActive ? 'activated' : 'deactivated'}.`);
    return rowOf(db, u);
  });
}

/** Replace the worker's site assignments with the given set (add, remove, change shift group). */
export async function setWorkerAssignments(id: string, desired: AssignmentInput[]): Promise<WorkerDetail> {
  await delay();
  return write((db) => {
    const actor = requireActor(db);
    const u = db.users.find((x) => x.id === id && isWorkerId(db, x.id));
    if (!u) throw notFound('Worker', id);
    const seen = new Set<string>();
    for (const d of desired) {
      if (!db.sites.some((s) => s.id === d.siteId)) throw invalid(`Site ${d.siteId} does not exist.`);
      if (seen.has(d.siteId)) throw invalid('A worker can only be assigned to the same site once.');
      seen.add(d.siteId);
      if (!/^[A-Z]$/.test(d.shiftGroup)) throw invalid('Shift group must be a single letter such as A or B.');
    }
    applyAssignments(db, actor, id, desired);
    return { ...rowOf(db, u), assignments: db.assignments.filter((a) => a.userId === id && !a.unassignedAt) };
  });
}

/** Shared by worker- and site-side assignment edits so audit entries are identical. */
export function applyAssignments(db: DbState, actor: { id: string; name: string }, userId: string, desired: AssignmentInput[], onlySiteId?: string) {
  const current = db.assignments.filter((a) => a.userId === userId && !a.unassignedAt && (!onlySiteId || a.siteId === onlySiteId));
  const name = db.users.find((u) => u.id === userId)?.fullName ?? userId;
  for (const cur of current) {
    const want = desired.find((d) => d.siteId === cur.siteId);
    const siteName = db.sites.find((s) => s.id === cur.siteId)?.name ?? cur.siteId;
    if (!want) {
      cur.unassignedAt = new Date().toISOString();
      audit(db, actor, 'WORKER_UNASSIGNED', 'SITE_ASSIGNMENT', cur.id, { siteId: cur.siteId, userId, shiftGroup: cur.shiftGroup }, null, `${name} removed from ${siteName}.`);
    } else if (want.shiftGroup !== cur.shiftGroup) {
      const prev = cur.shiftGroup;
      cur.shiftGroup = want.shiftGroup;
      audit(db, actor, 'ASSIGNMENT_CHANGED', 'SITE_ASSIGNMENT', cur.id, { siteId: cur.siteId, userId, shiftGroup: prev }, { siteId: cur.siteId, userId, shiftGroup: want.shiftGroup }, `${name}'s shift group at ${siteName} changed from ${prev} to ${want.shiftGroup}.`);
    }
  }
  for (const want of desired) {
    if (onlySiteId && want.siteId !== onlySiteId) continue;
    if (current.some((c) => c.siteId === want.siteId)) continue;
    const a: SiteAssignment = { id: nextId(db, 'ASG', 3), siteId: want.siteId, userId, shiftGroup: want.shiftGroup, assignedAt: new Date().toISOString(), unassignedAt: null, assignedBy: actor.id };
    db.assignments.push(a);
    const siteName = db.sites.find((s) => s.id === want.siteId)?.name ?? want.siteId;
    audit(db, actor, 'WORKER_ASSIGNED', 'SITE_ASSIGNMENT', a.id, null, { siteId: a.siteId, userId, shiftGroup: a.shiftGroup }, `${name} assigned to ${siteName} (group ${a.shiftGroup}).`);
  }
}
