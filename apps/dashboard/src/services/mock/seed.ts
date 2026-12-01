import type {
  Account, AttendanceRecord, AuditLog, EquipmentItem, FaceEmbedding, FlaggedEvent, FuelLevel, GeoPoint, Inspection, InspectionPhoto,
  MaintenanceAlert, MaintenanceCategory, Priority, ReportAttachment, Role, ShiftDefinition, ShiftReport, Site, SiteAssignment,
  TripPoint, User, UserRole, Vehicle, VehicleSession, EnrollmentStatus, RoleName,
} from '@/types/models';
import type { DbState, StoredWindow } from '@/types/db';
import { SCHEMA_VERSION } from '@/types/db';
import { createRng, type Rng } from '@/utils/prng';
import { hashDemoPassword } from '@/utils/hash';
import { MS_DAY, MS_HOUR, MS_MIN, shiftWindowAt, shiftWindowsBetween, siteDateKey } from '@/utils/time';
import { deriveManpower, distanceDriven, haversineMeters, isInsideGeofence } from '@/utils/calc';

export const DEMO_SEED_VALUE = 20260601;

export const DEMO_CREDENTIALS = [
  { role: 'ADMIN', name: 'Mostafa Rashad', email: 'admin@sfa.demo', password: 'Admin@12345' },
  { role: 'ADMIN', name: 'Dalia Mansour', email: 'dalia.mansour@sfa.demo', password: 'Admin@12345' },
  { role: 'SITE_LEADER', name: 'Hossam Abdelrahman', email: 'hossam.leader@sfa.demo', password: 'Leader@12345' },
  { role: 'SITE_LEADER', name: 'Tarek Salah', email: 'tarek.leader@sfa.demo', password: 'Leader@12345' },
] as const;

const WORKER_NAMES = [
  'Ahmed Fathy', 'Mohamed Saber', 'Mahmoud Elsayed', 'Ibrahim Nabil', 'Khaled Mostafa', 'Yasser Hamdy', 'Amr Gaber', 'Ali Hassan', 'Hany Zaki', 'Sherif Lotfy',
  'Waleed Fouad', 'Ayman Sobhy', 'Essam Barakat', 'Walid Shaker', 'Gamal Abdelaziz', 'Samir Taha', 'Nader Ramzy', 'Ramy Anwar', 'Tamer Kamel', 'Osama Reda',
  'Hatem Morsi', 'Medhat Said', 'Fady Samy', 'Basem Youssef', 'Adel Ragab', 'Ehab Salem', 'Magdy Fawzy', 'Ashraf Dessouky', 'Salah Eldin Omar', 'Mina Gerges',
];

// jobTitle, department
const ROLES_ROTA: [string, string][] = [
  ['Driller', 'Drilling'], ['Assistant Driller', 'Drilling'], ['Derrickhand', 'Drilling'], ['Truck Driver', 'Logistics'], ['Floorhand', 'Drilling'], ['Roughneck', 'Drilling'],
  ['Mud Engineer', 'Mud & Fluids'], ['Truck Driver', 'Logistics'], ['Rig Mechanic', 'Maintenance'], ['Electrician', 'Maintenance'], ['HSE Officer', 'HSE'], ['Crane Operator', 'Drilling'],
  ['Truck Driver', 'Logistics'], ['Welder', 'Maintenance'], ['Floorhand', 'Drilling'], ['Surveyor', 'Survey'], ['Truck Driver', 'Logistics'], ['Roughneck', 'Drilling'],
  ['Assistant Driller', 'Drilling'], ['Derrickhand', 'Drilling'], ['Rig Mechanic', 'Maintenance'], ['HSE Officer', 'HSE'], ['Truck Driver', 'Logistics'], ['Mud Engineer', 'Mud & Fluids'],
  ['Floorhand', 'Drilling'], ['Truck Driver', 'Logistics'], ['Roughneck', 'Drilling'], ['Crane Operator', 'Drilling'], ['Electrician', 'Maintenance'], ['Floorhand', 'Drilling'],
];

const SITE_PLAN = [
  { id: 'SITE-01', code: 'NDS', name: 'North Drilling Site', loc: 'Wadi El Natrun, Beheira, Egypt', desc: 'Deep water-well drilling programme, 17-1/2" to 12-1/4" hole sections.', lat: 30.4172, lng: 30.3445, radius: 450, first: '06:00', regular: 10, leader: 'L-001', created: 41 },
  { id: 'SITE-02', code: 'WWD', name: 'West Well Development', loc: 'Bahariya Oasis, Giza Governorate, Egypt', desc: 'Gas well development and completion works with workover rig.', lat: 28.3492, lng: 28.8618, radius: 600, first: '06:00', regular: 10, leader: 'L-001', created: 38 },
  { id: 'SITE-03', code: 'SWE', name: 'South Water Exploration', loc: 'Kharga Oasis, New Valley, Egypt', desc: 'Exploratory water wells, pump testing and aquifer logging.', lat: 25.4421, lng: 30.5497, radius: 350, first: '07:00', regular: 8, leader: 'L-002', created: 33 },
] as const;

const TASK_TEMPLATES = [
  (d: number) => `Drilled ahead with rotary assembly, cumulative +${d} m. Circulated bottoms-up and monitored mud weight and viscosity each hour.`,
  (d: number) => `Made up bottom-hole assembly and drilled ${d} m. Short trip to the casing shoe, hole conditioned, no overpull recorded.`,
  (d: number) => `Reamed tight spots, drilled ${d} m. Mud properties adjusted; shaker screens changed twice.`,
  (d: number) => `Tripped in with new bit, drilled ${d} m. Survey taken at connection; inclination within plan.`,
  (d: number) => `Drilling progressed ${d} m. Casing running preparation, tally checked and thread protectors removed.`,
  (d: number) => `Drilled ${d} m, circulated samples to surface and logged cuttings. Pump pressure stable throughout the shift.`,
];
const INCIDENTS = ['Minor hydraulic hose leak on catwalk, isolated and replaced.', 'Dropped-object near-miss on the rig floor; area barricaded and toolbox talk held.', 'Light-vehicle reversed into a barrier, no injury, no damage to equipment.'];
const HSE_EVENTS = ['Pre-tour safety meeting held with all crews.', 'Fire-drill completed in 4 min 20 s.', 'Hot-work permit issued for welding on the mud tank.', 'Stop-work called for missing guard on rotating equipment; corrected within 15 min.'];
const DELAY_CAUSES = ['Waiting on mud chemicals delivery', 'Pump liner washout, replaced', 'Dust storm reduced visibility', 'Generator fault, switched to standby unit', 'Top drive alarm, reset after inspection'];
const EQUIPMENT = ['Mud Pump #1', 'Mud Pump #2', 'Top Drive', 'Drawworks', 'Main Generator', 'BOP Stack'];

const VEHICLE_PLAN: { id: string; plate: string; type: string; make: string; model: string; year: number; odo: number; site: string }[] = [
  { id: 'VEH-01', plate: 'LGN 4821', type: 'Pickup', make: 'Toyota', model: 'Hilux', year: 2022, odo: 48210, site: 'SITE-01' },
  { id: 'VEH-02', plate: 'LGN 7390', type: 'Pickup', make: 'Mitsubishi', model: 'L200', year: 2021, odo: 76540, site: 'SITE-01' },
  { id: 'VEH-03', plate: 'KHR 2284', type: 'Pickup', make: 'Isuzu', model: 'D-Max', year: 2023, odo: 31970, site: 'SITE-02' },
  { id: 'VEH-04', plate: 'KHR 9156', type: 'Water Tanker', make: 'Mercedes-Benz', model: 'Actros 2640', year: 2020, odo: 142330, site: 'SITE-02' },
  { id: 'VEH-05', plate: 'DKH 3317', type: 'Flatbed Truck', make: 'Hino', model: '500 Series', year: 2019, odo: 188760, site: 'SITE-03' },
  { id: 'VEH-06', plate: 'DKH 6602', type: 'SUV', make: 'Toyota', model: 'Land Cruiser 79', year: 2022, odo: 54120, site: 'SITE-03' },
  { id: 'VEH-07', plate: 'LGN 1045', type: 'Pickup', make: 'Ford', model: 'Ranger', year: 2021, odo: 69880, site: 'SITE-01' },
  { id: 'VEH-08', plate: 'KHR 8873', type: 'Mud Tanker', make: 'MAN', model: 'TGS 33.440', year: 2018, odo: 211450, site: 'SITE-02' },
];

const FUEL: FuelLevel[] = ['QUARTER', 'HALF', 'THREE_QUARTERS', 'FULL'];
const ISSUE_PLAN: { cat: MaintenanceCategory; desc: string; prio: Priority }[] = [
  { cat: 'ENGINE_PROBLEM', desc: 'Engine hesitates under load and idles roughly after long haul on the sand track.', prio: 'HIGH' },
  { cat: 'TIRE_DAMAGE', desc: 'Sidewall cut on rear-left tyre after rock strike; spare fitted at roadside.', prio: 'MEDIUM' },
  { cat: 'BRAKE_PROBLEM', desc: 'Soft brake pedal and grinding noise when stopping with a loaded bed.', prio: 'CRITICAL' },
  { cat: 'WARNING_LIGHT', desc: 'Check-engine light came on twice during the return trip, then went out.', prio: 'LOW' },
  { cat: 'MECHANICAL_ISSUE', desc: 'Clutch slipping in third gear on inclines; transmission hot after the trip.', prio: 'HIGH' },
  { cat: 'WARNING_LIGHT', desc: 'Battery warning light on dashboard, alternator belt squealing at start-up.', prio: 'MEDIUM' },
  { cat: 'OTHER', desc: 'Driver-side mirror cracked and door seal torn after a gate-post scrape.', prio: 'LOW' },
  { cat: 'TIRE_DAMAGE', desc: 'Front-right tyre pressure dropping slowly; embedded screw found at inspection.', prio: 'MEDIUM' },
  { cat: 'MECHANICAL_ISSUE', desc: 'Power-steering fluid leak, small puddle under the vehicle after parking.', prio: 'MEDIUM' },
];

function offsetPoint(c: GeoPoint, meters: number, bearingRad: number): GeoPoint {
  const dLat = (meters * Math.cos(bearingRad)) / 111_320;
  const dLng = (meters * Math.sin(bearingRad)) / (111_320 * Math.cos((c.lat * Math.PI) / 180));
  return { lat: +(c.lat + dLat).toFixed(6), lng: +(c.lng + dLng).toFixed(6) };
}
const randomInside = (rng: Rng, c: GeoPoint, radius: number) => offsetPoint(c, Math.sqrt(rng.next()) * radius * 0.85, rng.float(0, Math.PI * 2));

export function buildSeed(anchorMs: number = Date.now()): DbState {
  const rng = createRng(DEMO_SEED_VALUE);
  const iso = (ms: number) => new Date(ms).toISOString();
  const counters: Record<string, number> = {};
  const nid = (prefix: string, width = 4) => {
    counters[prefix] = (counters[prefix] ?? 0) + 1;
    return `${prefix}-${String(counters[prefix]).padStart(width, '0')}`;
  };
  const now = anchorMs;

  /* ---------- roles & users ---------- */
  const roles: Role[] = ([
    ['ADMIN', 'Full dashboard access'], ['SITE_LEADER', 'Full dashboard access; submits shift reports'], ['WORKER', 'Field worker using the mobile app'], ['DRIVER', 'Worker who can claim vehicles'],
  ] as [RoleName, string][]).map(([name, description], i) => ({ id: `ROLE-${i + 1}`, name, description }));
  const roleId = (n: RoleName) => roles.find((r) => r.name === n)!.id;

  const users: User[] = [];
  const userRoles: UserRole[] = [];
  const faceEmbeddings: FaceEmbedding[] = [];
  const accounts: Account[] = [];

  const staff = [
    { id: 'A-001', name: DEMO_CREDENTIALS[0].name, email: DEMO_CREDENTIALS[0].email, role: 'ADMIN' as const, title: 'Operations Administrator', dept: 'Management', pw: DEMO_CREDENTIALS[0].password },
    { id: 'A-002', name: DEMO_CREDENTIALS[1].name, email: DEMO_CREDENTIALS[1].email, role: 'ADMIN' as const, title: 'HR & Compliance Administrator', dept: 'Management', pw: DEMO_CREDENTIALS[1].password },
    { id: 'L-001', name: DEMO_CREDENTIALS[2].name, email: DEMO_CREDENTIALS[2].email, role: 'SITE_LEADER' as const, title: 'Site Leader', dept: 'Drilling', pw: DEMO_CREDENTIALS[2].password },
    { id: 'L-002', name: DEMO_CREDENTIALS[3].name, email: DEMO_CREDENTIALS[3].email, role: 'SITE_LEADER' as const, title: 'Site Leader', dept: 'Drilling', pw: DEMO_CREDENTIALS[3].password },
  ];
  staff.forEach((s, i) => {
    users.push({
      id: s.id, fullName: s.name, email: s.email, employeeNumber: `EMP-${String(9001 + i)}`, phone: `+20 100 555 ${String(1000 + i * 37)}`,
      jobTitle: s.title, department: s.dept, isActive: true, registeredAt: iso(now - (120 - i) * MS_DAY), lastLoginAt: null,
    });
    userRoles.push({ userId: s.id, roleId: roleId(s.role) });
    accounts.push({
      id: `ACC-${String(i + 1).padStart(3, '0')}`, userId: s.id, role: s.role, fullName: s.name, email: s.email, isActive: true,
      passwordHash: hashDemoPassword(s.pw), lastLoginAt: null, createdAt: iso(now - (120 - i) * MS_DAY),
    });
  });

  const workerIds: string[] = [];
  const inactiveWorker = 'W-027';
  const enrollmentOf = (n: number): EnrollmentStatus => (n === 28 ? 'PENDING' : n === 29 ? 'RE_ENROLL_REQUIRED' : n === 30 ? 'NOT_ENROLLED' : n === 26 ? 'PENDING' : 'ENROLLED');
  WORKER_NAMES.forEach((name, i) => {
    const n = i + 1;
    const id = `W-${String(n).padStart(3, '0')}`;
    workerIds.push(id);
    const [title, dept] = ROLES_ROTA[i];
    const registered = now - rng.int(60, 400) * MS_DAY;
    users.push({
      id, fullName: name, email: `${name.toLowerCase().replace(/[^a-z ]/g, '').replace(/ /g, '.')}@fieldco.demo`,
      employeeNumber: `EMP-${String(1000 + n * 7)}`, phone: `+20 10${rng.int(1, 5)} ${rng.int(100, 999)} ${rng.int(1000, 9999)}`,
      jobTitle: title, department: dept, isActive: id !== inactiveWorker, registeredAt: iso(registered), lastLoginAt: null,
    });
    userRoles.push({ userId: id, roleId: roleId('WORKER') });
    if (title.includes('Driver')) userRoles.push({ userId: id, roleId: roleId('DRIVER') });
    const st = enrollmentOf(n);
    faceEmbeddings.push({
      id: nid('FE', 3), userId: id, status: st, enrolledAt: st === 'ENROLLED' ? iso(registered + MS_DAY) : null,
      modelVersion: st === 'ENROLLED' ? 'face-embed-v2' : null, qualityScore: st === 'ENROLLED' ? +rng.float(0.86, 0.99).toFixed(2) : null,
    });
  });

  /* ---------- sites, shift definitions, assignments ---------- */
  const sites: Site[] = SITE_PLAN.map((p) => {
    const shift: ShiftDefinition = {
      id: `SHIFT-${p.id.slice(-2)}`, siteId: p.id, shiftLengthHours: 12, firstShiftStart: p.first, regularHoursPerShift: p.regular,
      reportGraceMinutes: 30, lateToleranceMinutes: 15,
    };
    return {
      id: p.id, code: p.code, name: p.name, locationLabel: p.loc, description: p.desc, geofence: { lat: p.lat, lng: p.lng, radiusMeters: p.radius },
      status: 'ACTIVE', createdBy: 'A-001', createdAt: iso(now - p.created * MS_DAY), updatedAt: iso(now - p.created * MS_DAY), shift,
    };
  });

  const assignments: SiteAssignment[] = [];
  const siteWorkers: Record<string, string[]> = { 'SITE-01': [], 'SITE-02': [], 'SITE-03': [] };
  const ranges: [string, number, number][] = [['SITE-01', 1, 12], ['SITE-02', 10, 21], ['SITE-03', 19, 30]];
  for (const [siteId, from, to] of ranges) {
    let idx = 0;
    for (let n = from; n <= to; n++) {
      const uid = `W-${String(n).padStart(3, '0')}`;
      const group = idx % 2 === 0 ? 'A' : 'B';
      idx++;
      siteWorkers[siteId].push(uid);
      assignments.push({
        id: nid('ASG', 3), siteId, userId: uid, shiftGroup: group, assignedAt: iso(now - rng.int(20, 35) * MS_DAY), unassignedAt: null, assignedBy: 'A-001',
      });
    }
  }
  for (const p of SITE_PLAN) {
    assignments.push({ id: nid('ASG', 3), siteId: p.id, userId: p.leader, shiftGroup: 'A', assignedAt: iso(now - p.created * MS_DAY), unassignedAt: null, assignedBy: 'A-001' });
  }
  // Worker 12 is also at SITE-02, group letters were assigned per site above; overlapping workers are resolved by conflict checks below.

  /* ---------- attendance ---------- */
  const attendance: AttendanceRecord[] = [];
  const busy: Record<string, [number, number][]> = {};
  const overlaps = (uid: string, a: number, b: number) => (busy[uid] ?? []).some(([s, e]) => a < e && b > s);
  const enrolled = new Set(faceEmbeddings.filter((f) => f.status === 'ENROLLED').map((f) => f.userId));
  const historyDays = 10;
  const from = now - historyDays * MS_DAY;

  for (const site of sites) {
    const wins = shiftWindowsBetween(site.shift, site.code, from, now);
    for (const w of wins) {
      const group = assignments.filter((a) => a.siteId === site.id && a.shiftGroup === w.letter && a.userId.startsWith('W-'));
      for (const a of group) {
        if (a.userId === inactiveWorker || !enrolled.has(a.userId)) continue;
        if (!rng.chance(0.88)) continue;
        const inMs = w.start + rng.int(-8, 22) * MS_MIN;
        if (inMs > now - 5 * MS_MIN) continue;
        const outMsFull = w.start + Math.round(rng.float(9.2, 12.4) * MS_HOUR);
        if (overlaps(a.userId, inMs, Math.min(outMsFull, now))) continue;
        const isCurrent = w.end > now;
        const roll = rng.next();
        let rec: AttendanceRecord;
        const base = {
          id: nid('ATT', 6), userId: a.userId, siteId: site.id, checkInAt: iso(inMs), faceMatch: 'PASSED' as const, liveness: 'PASSED' as const,
          mockLocation: false, insideGeofence: true, verificationStatus: 'VERIFIED' as const, origin: 'DEMO_SEED' as const,
        };
        const inLoc = randomInside(rng, site.geofence, site.geofence.radiusMeters);
        if (roll < 0.03) {
          rec = { ...base, checkInLocation: inLoc, checkOutAt: null, checkOutLocation: null, checkOutVerified: false, mockLocation: true, verificationStatus: 'REJECTED', liveness: 'NOT_CHECKED', syncedAt: iso(inMs + 2 * MS_MIN) };
        } else if (roll < 0.06) {
          rec = { ...base, checkInLocation: inLoc, checkOutAt: null, checkOutLocation: null, checkOutVerified: false, liveness: 'FAILED', verificationStatus: 'REJECTED', syncedAt: iso(inMs + 90_000) };
        } else if (roll < 0.08) {
          const far = offsetPoint(site.geofence, site.geofence.radiusMeters * rng.float(1.4, 2.6), rng.float(0, Math.PI * 2));
          rec = { ...base, checkInLocation: far, checkOutAt: null, checkOutLocation: null, checkOutVerified: false, insideGeofence: false, verificationStatus: 'REJECTED', syncedAt: iso(inMs + 60_000) };
        } else if (isCurrent || outMsFull > now) {
          rec = { ...base, checkInLocation: inLoc, checkOutAt: null, checkOutLocation: null, checkOutVerified: false, syncedAt: iso(Math.min(now - 2 * MS_MIN, inMs + rng.int(1, 20) * MS_MIN)) };
        } else if (roll < 0.12) {
          rec = { ...base, checkInLocation: inLoc, checkOutAt: null, checkOutLocation: null, checkOutVerified: false, syncedAt: iso(inMs + 3 * MS_MIN) };
        } else if (roll < 0.14) {
          rec = { ...base, checkInLocation: inLoc, checkOutAt: iso(outMsFull), checkOutLocation: randomInside(rng, site.geofence, site.geofence.radiusMeters), checkOutVerified: false, syncedAt: iso(outMsFull + 4 * MS_MIN) };
        } else {
          rec = { ...base, checkInLocation: inLoc, checkOutAt: iso(outMsFull), checkOutLocation: randomInside(rng, site.geofence, site.geofence.radiusMeters), checkOutVerified: true, syncedAt: iso(outMsFull + rng.int(1, 12) * MS_MIN) };
        }
        (busy[a.userId] ??= []).push([inMs, rec.checkOutAt ? new Date(rec.checkOutAt).getTime() : Math.min(now, w.end)]);
        attendance.push(rec);
      }
    }
  }
  attendance.sort((x, y) => x.checkInAt.localeCompare(y.checkInAt));

  /* ---------- reports & windows ---------- */
  const reports: ShiftReport[] = [];
  const windows: StoredWindow[] = [];
  const events: FlaggedEvent[] = [];
  const depth: Record<string, number> = { 'SITE-01': 412, 'SITE-02': 1860, 'SITE-03': 96 };
  const missedPlan = new Set<string>();
  const leaderOf = (siteId: string) => SITE_PLAN.find((s) => s.id === siteId)!.leader;

  const reportWindowsFrom = now - 6 * MS_DAY;
  for (const site of sites) {
    const wins = shiftWindowsBetween(site.shift, site.code, reportWindowsFrom, now + 1);
    wins.forEach((w, wi) => {
      const sw: StoredWindow = { id: nid('WIN', 4), siteId: site.id, shiftIdentifier: w.shiftIdentifier, windowStart: iso(w.start), windowEnd: iso(w.end), reportId: null, missedAt: null, missedEventId: null };
      windows.push(sw);
      const closed = w.end <= now;
      if (!closed) return; // currently open window: left for the dashboard demo
      const graceEnd = w.end + site.shift.reportGraceMinutes * MS_MIN;
      const shouldMiss = (site.id === 'SITE-02' && wi === 3) || (site.id === 'SITE-03' && wi === 6);
      if (shouldMiss && graceEnd <= now) {
        sw.missedAt = iso(graceEnd);
        missedPlan.add(sw.id);
        return;
      }
      const manIds = deriveManpower(attendance, site.id, w.start, w.end, now);
      const added = rng.int(14, 58);
      const delayed = rng.chance(0.3);
      const delta = delayed ? Math.round(added / 2) : added;
      depth[site.id] += delta;
      const equipment: EquipmentItem[] = EQUIPMENT.slice(0, 4 + rng.int(0, 2)).map((name) => ({ name, condition: 'OPERATIONAL', note: '' }));
      const failed = rng.chance(0.18);
      if (failed) {
        const e = rng.pick(equipment);
        e.condition = rng.chance(0.5) ? 'FAILED' : 'DEGRADED';
        e.note = e.condition === 'FAILED' ? `${e.name} stopped on high-pressure alarm; repair crew called.` : `${e.name} running below rated output; monitoring.`;
      }
      const reportId = nid('RPT', 4);
      const submittedMs = w.end - rng.int(0, 25) * MS_MIN + (rng.chance(0.2) ? rng.int(8, 26) * MS_MIN : 0);
      const atts: ReportAttachment[] = [];
      const nPhotos = rng.int(0, 3);
      for (let p = 0; p < nPhotos; p++) atts.push({ id: nid('RAT', 4), reportId, kind: 'PHOTO', fileName: `${w.shiftIdentifier}-photo-${p + 1}.jpg`, url: null, durationSec: null, placeholder: true });
      if (rng.chance(0.25)) atts.push({ id: nid('RAT', 4), reportId, kind: 'VOICE_NOTE', fileName: `${w.shiftIdentifier}-note.m4a`, url: null, durationSec: rng.int(20, 95), placeholder: true });
      const age = now - w.end;
      reports.push({
        id: reportId, siteId: site.id, shiftIdentifier: w.shiftIdentifier, windowStart: iso(w.start), windowEnd: iso(w.end), submittedAt: iso(submittedMs), submittedBy: leaderOf(site.id),
        workCompleted: rng.pick(TASK_TEMPLATES)(delta),
        progressMetric: { label: site.id === 'SITE-02' ? 'Measured depth' : 'Drilled depth', value: depth[site.id], unit: 'm' },
        manpowerOnSite: manIds.length, manpowerWorkerIds: manIds, equipment,
        incidents: rng.chance(0.15) ? [rng.pick(INCIDENTS)] : [], hseEvents: rng.chance(0.6) ? [rng.pick(HSE_EVENTS)] : [],
        delays: delayed ? [`${rng.int(1, 4)} h non-productive time`] : [], delayCauses: delayed ? [rng.pick(DELAY_CAUSES)] : [],
        status: age > 2 * MS_DAY && rng.chance(0.8) ? 'REVIEWED' : 'SUBMITTED',
        reviewNote: null, reviewedBy: null, reviewedAt: null, origin: 'DEMO_SEED', attachments: atts,
      });
      sw.reportId = reportId;
    });
  }
  for (const r of reports) {
    if (r.status === 'REVIEWED') {
      r.reviewedBy = 'A-001';
      r.reviewedAt = iso(new Date(r.submittedAt!).getTime() + rng.int(40, 600) * MS_MIN);
      r.reviewNote = 'Checked against attendance and equipment log. No follow-up needed.';
    }
  }

  /* ---------- vehicles, sessions, inspections, trip points ---------- */
  const drivers = users.filter((u) => u.jobTitle.includes('Driver')).map((u) => u.id);
  const vehicles: Vehicle[] = VEHICLE_PLAN.map((v) => ({
    id: v.id, plateNumber: v.plate, vehicleType: v.type, make: v.make, model: v.model, year: v.year, status: 'AVAILABLE', currentSiteId: v.site, assignedDriverId: null,
    odometerKm: v.odo, fuelLevel: rng.pick(FUEL), lastKnownLocation: null, isActive: true, createdAt: iso(now - rng.int(150, 700) * MS_DAY),
  }));
  const sessions: VehicleSession[] = [];
  const inspections: Inspection[] = [];
  const tripPoints: TripPoint[] = [];
  const perVehicle = [3, 3, 3, 2, 2, 2, 2, 1]; // = 18 sessions
  const activeVehicles = new Set(['VEH-01', 'VEH-03']);
  const slots: { vi: number; k: number; dayOffset: number }[] = [];
  perVehicle.forEach((n, vi) => {
    for (let k = 0; k < n; k++) slots.push({ vi, k, dayOffset: 11 - Math.round(((k + 1) / (n + 0.4)) * 10) + rng.int(0, 1) });
  });
  // Pre-compute odometer start so each vehicle ends at its configured reading.
  const plannedDist = new Map<string, number[]>();
  VEHICLE_PLAN.forEach((v, vi) => plannedDist.set(v.id, Array.from({ length: perVehicle[vi] }, () => rng.int(18, 142))));
  const completedSessions: VehicleSession[] = [];

  VEHICLE_PLAN.forEach((vp, vi) => {
    let odo = vp.odo - plannedDist.get(vp.id)!.reduce((a, b) => a + b, 0);
    const site = sites.find((s) => s.id === vp.site)!;
    const destSite = sites[(vi + 1) % 3];
    for (let k = 0; k < perVehicle[vi]; k++) {
      const isLast = k === perVehicle[vi] - 1;
      const isActive = isLast && activeVehicles.has(vp.id);
      const dist = plannedDist.get(vp.id)![k];
      const day = slots.find((s) => s.vi === vi && s.k === k)!.dayOffset;
      const startMs = isActive ? now - rng.int(55, 140) * MS_MIN : now - day * MS_DAY - 3 * MS_DAY + rng.int(6, 11) * MS_HOUR - rng.int(0, 1) * MS_DAY * 0;
      const durMs = Math.round((dist / rng.float(38, 55)) * MS_HOUR);
      const endMs = startMs + durMs;
      const startLoc = randomInside(rng, site.geofence, 120);
      const endLoc = isActive ? null : randomInside(rng, destSite.geofence, 120);
      const driver = drivers[(vi + k) % drivers.length];
      const sid = nid('VS', 4);
      const session: VehicleSession = {
        id: sid, vehicleId: vp.id, driverId: driver, siteId: site.id, startedAt: iso(startMs), endedAt: isActive ? null : iso(endMs), startLocation: startLoc, endLocation: endLoc,
        startOdometerKm: odo, endOdometerKm: isActive ? null : odo + dist, status: isActive ? 'ACTIVE' : 'COMPLETED', origin: 'DEMO_SEED',
      };
      sessions.push(session);
      // pre-trip inspection
      const preId = nid('INS', 4);
      const slotsPhoto: InspectionPhoto['slot'][] = ['FRONT', 'REAR', 'LEFT', 'RIGHT', 'DASHBOARD'];
      const mkPhotos = (inspId: string, which: InspectionPhoto['slot'][]): InspectionPhoto[] =>
        which.map((slot) => ({ id: nid('IPH', 4), inspectionId: inspId, slot, fileName: `${inspId}-${slot.toLowerCase()}.jpg`, url: null, placeholder: true }));
      inspections.push({
        id: preId, sessionId: sid, vehicleId: vp.id, type: 'PRE_TRIP', performedAt: iso(startMs - 6 * MS_MIN), odometerKm: odo, fuelLevel: rng.pick(FUEL), warningLightsOn: false,
        existingDamage: rng.chance(0.15), issueDescription: null, damageChecklist: [], reportedIssues: [], photos: mkPhotos(preId, slotsPhoto),
      });
      // trip points
      const steps = 12;
      const pts = isActive ? Math.max(3, Math.round((now - startMs) / (12 * MS_MIN))) : steps;
      const target = endLoc ?? offsetPoint(startLoc, 18_000, 1.1);
      for (let p = 0; p <= pts; p++) {
        const f = isActive ? p / Math.max(pts * 1.8, 1) : p / pts;
        const jitter = () => rng.float(-0.004, 0.004) * Math.sin(f * Math.PI);
        const at = isActive ? startMs + p * 12 * MS_MIN : startMs + Math.round((durMs * p) / pts);
        tripPoints.push({
          id: nid('TP', 5), sessionId: sid, recordedAt: iso(Math.min(at, now)), lat: +(startLoc.lat + (target.lat - startLoc.lat) * f + jitter()).toFixed(6),
          lng: +(startLoc.lng + (target.lng - startLoc.lng) * f + jitter()).toFixed(6), speedKmh: p === 0 || p === pts ? 0 : Math.round(rng.float(34, 78)),
        });
      }
      if (!isActive) completedSessions.push(session);
      odo += dist;
    }
  });

  // Post-trip inspections: some report issues, which drives maintenance alerts.
  const lastCompletedOf = (vid: string) => [...completedSessions].filter((s) => s.vehicleId === vid).pop();
  const mustIssue = new Set<string>([lastCompletedOf('VEH-05')!.id, lastCompletedOf('VEH-08')!.id, lastCompletedOf('VEH-02')!.id]);
  const optional = completedSessions.filter((s) => !mustIssue.has(s.id));
  const issueSessionIds = [...mustIssue, ...rng.shuffle(optional).slice(0, ISSUE_PLAN.length - mustIssue.size).map((s) => s.id)];
  const areas = ['Front bumper', 'Rear bumper', 'Left side', 'Right side', 'Windshield', 'Tyres', 'Underbody'];
  const alertForSession = new Map<string, number>();
  completedSessions.forEach((s) => {
    const idx = issueSessionIds.indexOf(s.id);
    const hasIssue = idx >= 0;
    const insId = nid('INS', 4);
    const issue = hasIssue ? ISSUE_PLAN[idx] : null;
    if (issue) alertForSession.set(s.id, idx);
    inspections.push({
      id: insId, sessionId: s.id, vehicleId: s.vehicleId, type: 'POST_TRIP', performedAt: iso(new Date(s.endedAt!).getTime() + rng.int(4, 18) * MS_MIN), odometerKm: s.endOdometerKm!,
      fuelLevel: rng.pick(FUEL), warningLightsOn: issue?.cat === 'WARNING_LIGHT' ? true : false, existingDamage: null, issueDescription: issue ? issue.desc : null,
      damageChecklist: areas.map((area) => ({ area, damaged: issue?.cat === 'TIRE_DAMAGE' && area === 'Tyres' ? true : issue?.cat === 'OTHER' && area === 'Left side' ? true : false })),
      reportedIssues: issue ? [issue.desc] : [], photos: [{ id: nid('IPH', 4), inspectionId: insId, slot: 'DASHBOARD', fileName: `${insId}-dashboard.jpg`, url: null, placeholder: true }],
    });
  });

  // Vehicles: current state from sessions
  for (const v of vehicles) {
    const mine = sessions.filter((s) => s.vehicleId === v.id).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const last = mine[mine.length - 1];
    if (last.status === 'ACTIVE') {
      v.status = 'IN_USE';
      v.assignedDriverId = last.driverId;
      const pts = tripPoints.filter((t) => t.sessionId === last.id);
      const lp = pts[pts.length - 1];
      v.lastKnownLocation = { lat: lp.lat, lng: lp.lng, at: lp.recordedAt };
    } else {
      v.lastKnownLocation = { ...(last.endLocation as GeoPoint), at: last.endedAt! };
      const dest = sites.find((s) => haversineMeters(s.geofence, last.endLocation!) < 1000);
      if (dest) v.currentSiteId = dest.id;
    }
    v.odometerKm = last.status === 'ACTIVE' ? last.startOdometerKm : last.endOdometerKm!;
    v.fuelLevel = inspections.filter((i) => i.vehicleId === v.id).sort((a, b) => a.performedAt.localeCompare(b.performedAt)).pop()?.fuelLevel ?? v.fuelLevel;
  }

  /* ---------- maintenance alerts ---------- */
  const statusPlan: MaintenanceAlert['status'][] = ['OPEN', 'OPEN', 'UNDER_REVIEW', 'UNDER_REVIEW', 'IN_PROGRESS', 'IN_PROGRESS', 'RESOLVED', 'RESOLVED', 'RESOLVED'];
  const alerts: MaintenanceAlert[] = [];
  issueSessionIds.forEach((sid, i) => {
    const s = sessions.find((x) => x.id === sid)!;
    const plan = ISSUE_PLAN[i];
    const post = inspections.find((x) => x.sessionId === sid && x.type === 'POST_TRIP')!;
    // Force deterministic statuses for vehicles we keep unavailable.
    let status = statusPlan[i];
    if (s.vehicleId === 'VEH-05') status = 'IN_PROGRESS';
    if (s.vehicleId === 'VEH-08') status = 'OPEN';
    const reportedAt = new Date(post.performedAt).getTime();
    const resolved = status === 'RESOLVED';
    alerts.push({
      id: nid('MA', 3), vehicleId: s.vehicleId, reportedBy: s.driverId, category: s.vehicleId === 'VEH-08' ? 'BRAKE_PROBLEM' : s.vehicleId === 'VEH-05' ? 'MECHANICAL_ISSUE' : plan.cat,
      description: s.vehicleId === 'VEH-08' ? ISSUE_PLAN[2].desc : s.vehicleId === 'VEH-05' ? ISSUE_PLAN[4].desc : plan.desc, reportedAt: iso(reportedAt),
      priority: s.vehicleId === 'VEH-08' ? 'CRITICAL' : s.vehicleId === 'VEH-05' ? 'HIGH' : plan.prio, status, inspectionId: post.id,
      resolutionDetails: resolved ? 'Parts replaced and road-tested by workshop. Cleared for service.' : null,
      resolvedAt: resolved ? iso(reportedAt + rng.int(1, 3) * MS_DAY) : null, updatedAt: iso(resolved ? reportedAt + 2 * MS_DAY : reportedAt + rng.int(10, 300) * MS_MIN),
    });
  });
  // keep issue text on the inspection consistent with the (possibly overridden) alert
  for (const a of alerts) {
    const ins = inspections.find((x) => x.id === a.inspectionId)!;
    ins.issueDescription = a.description;
    ins.reportedIssues = [a.description];
  }
  const v05 = vehicles.find((v) => v.id === 'VEH-05')!;
  v05.status = 'UNDER_MAINTENANCE';
  const v08 = vehicles.find((v) => v.id === 'VEH-08')!;
  v08.status = 'OUT_OF_SERVICE';
  // Consistency: a vehicle with an unresolved HIGH/CRITICAL fault is never left "Available".
  for (const v of vehicles) {
    const blocking = alerts.some((a) => a.vehicleId === v.id && a.status !== 'RESOLVED' && (a.priority === 'HIGH' || a.priority === 'CRITICAL'));
    if (blocking && v.status === 'AVAILABLE') v.status = 'UNDER_MAINTENANCE';
  }

  /* ---------- flagged events ---------- */
  const pushEvent = (e: Omit<FlaggedEvent, 'id' | 'reviewNotes' | 'reviewedBy' | 'reviewedAt' | 'reviewStatus'> & { reviewStatus?: FlaggedEvent['reviewStatus'] }) => {
    const ev: FlaggedEvent = { id: nid('FE-EVT', 3), reviewNotes: [], reviewedBy: null, reviewedAt: null, reviewStatus: 'NEW', ...e };
    events.push(ev);
    return ev;
  };
  const nameOf = (id: string) => users.find((u) => u.id === id)?.fullName ?? id;
  for (const r of attendance) {
    const site = sites.find((s) => s.id === r.siteId)!;
    if (r.mockLocation) {
      pushEvent({ type: 'MOCK_LOCATION', workerId: r.userId, siteId: r.siteId, vehicleId: null, occurredAt: r.checkInAt, severity: 'HIGH', description: `Mock-location provider detected on ${nameOf(r.userId)}'s device during check-in at ${site.name}. Attendance was rejected.`, relatedEntityType: 'ATTENDANCE_RECORD', relatedEntityId: r.id });
    } else if (r.liveness === 'FAILED') {
      pushEvent({ type: 'FAILED_LIVENESS', workerId: r.userId, siteId: r.siteId, vehicleId: null, occurredAt: r.checkInAt, severity: 'MEDIUM', description: `Liveness check failed for ${nameOf(r.userId)} at ${site.name}. Check-in was not accepted.`, relatedEntityType: 'ATTENDANCE_RECORD', relatedEntityId: r.id });
    } else if (!r.insideGeofence) {
      const d = Math.round(haversineMeters(r.checkInLocation, site.geofence));
      pushEvent({ type: 'OUTSIDE_GEOFENCE', workerId: r.userId, siteId: r.siteId, vehicleId: null, occurredAt: r.checkInAt, severity: 'MEDIUM', description: `Check-in attempt ${d} m from the ${site.name} centre (radius ${site.geofence.radiusMeters} m).`, relatedEntityType: 'ATTENDANCE_RECORD', relatedEntityId: r.id });
    }
  }
  // Missing check-outs from completed windows
  const missingOut = attendance.filter((r) => !r.checkOutAt && r.verificationStatus === 'VERIFIED' && new Date(r.checkInAt).getTime() < now - 14 * MS_HOUR).slice(0, 2);
  for (const r of missingOut) {
    pushEvent({ type: 'MISSING_CHECKOUT', workerId: r.userId, siteId: r.siteId, vehicleId: null, occurredAt: iso(new Date(r.checkInAt).getTime() + 13 * MS_HOUR), severity: 'LOW', description: `${nameOf(r.userId)} has no check-out for the shift that began ${r.checkInAt.slice(0, 16).replace('T', ' ')} UTC. Hours are not counted until reviewed.`, relatedEntityType: 'ATTENDANCE_RECORD', relatedEntityId: r.id });
  }
  for (const w of windows.filter((x) => x.missedAt)) {
    const site = sites.find((s) => s.id === w.siteId)!;
    const ev = pushEvent({ type: 'MISSED_REPORTING_WINDOW', workerId: null, siteId: w.siteId, vehicleId: null, occurredAt: w.missedAt!, severity: 'HIGH', description: `No shift report was submitted for ${w.shiftIdentifier} at ${site.name} before the reporting window closed.`, relatedEntityType: 'REPORT_WINDOW', relatedEntityId: w.id });
    w.missedEventId = ev.id;
  }
  for (const a of alerts.filter((x) => x.priority === 'HIGH' || x.priority === 'CRITICAL' || x.category === 'ENGINE_PROBLEM')) {
    pushEvent({ type: 'REPORTED_VEHICLE_FAULT', workerId: a.reportedBy, siteId: null, vehicleId: a.vehicleId, occurredAt: a.reportedAt, severity: a.priority, description: `${vehicles.find((v) => v.id === a.vehicleId)!.plateNumber}: ${a.description}`, relatedEntityType: 'MAINTENANCE_ALERT', relatedEntityId: a.id });
  }
  events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  // renumber after sort so IDs run chronologically
  events.forEach((e, i) => { e.id = `FE-EVT-${String(i + 1).padStart(3, '0')}`; });
  counters['FE-EVT'] = events.length;
  for (const w of windows) if (w.missedEventId) { const ev = events.find((e) => e.relatedEntityId === w.id)!; w.missedEventId = ev.id; }
  // Some events already reviewed, to make the review workflow tangible.
  events.forEach((e, i) => {
    if (i % 4 === 1 && now - new Date(e.occurredAt).getTime() > 2 * MS_DAY) {
      e.reviewStatus = i % 8 === 1 ? 'RESOLVED' : 'REVIEWED';
      e.reviewedBy = 'A-001';
      e.reviewedAt = iso(new Date(e.occurredAt).getTime() + 5 * MS_HOUR);
      e.reviewNotes.push({ id: `RN-${e.id}-1`, at: e.reviewedAt, by: 'A-001', text: e.reviewStatus === 'RESOLVED' ? 'Spoke with the worker and supervisor; cause understood and corrected.' : 'Reviewed. Pattern monitored for the next two weeks.' });
    }
  });

  /* ---------- audit logs ---------- */
  const audit: AuditLog[] = [];
  const log = (at: number, actor: string, action: string, entityType: AuditLog['entityType'], entityId: string, prev: unknown, next: unknown, description: string) =>
    audit.push({ id: '', actorId: actor, actorName: nameOf(actor), action, entityType, entityId, previousValue: prev, newValue: next, timestamp: iso(at), description });
  accounts.forEach((a, i) => log(now - (120 - i) * MS_DAY, 'A-001', 'ACCOUNT_CREATED', 'ACCOUNT', a.id, null, { email: a.email, role: a.role }, `Account created for ${a.fullName} (${a.role.replace('_', ' ').toLowerCase()}).`));
  sites.forEach((s) => {
    const t = new Date(s.createdAt).getTime();
    log(t, 'A-001', 'SITE_CREATED', 'SITE', s.id, null, { name: s.name, geofence: s.geofence, status: s.status }, `Site "${s.name}" created with a ${s.geofence.radiusMeters} m geofence.`);
    log(t + 4 * MS_MIN, 'A-001', 'SHIFT_DEFINITION_CHANGED', 'SHIFT_DEFINITION', s.shift.id, null, { shiftLengthHours: s.shift.shiftLengthHours, firstShiftStart: s.shift.firstShiftStart, regularHoursPerShift: s.shift.regularHoursPerShift }, `Shift definition configured for ${s.name}.`);
  });
  assignments.filter((a) => a.userId.startsWith('W-')).forEach((a, i) => {
    if (i % 4 === 0) log(new Date(a.assignedAt).getTime(), 'A-001', 'WORKER_ASSIGNED', 'SITE_ASSIGNMENT', a.id, null, { siteId: a.siteId, userId: a.userId, shiftGroup: a.shiftGroup }, `${nameOf(a.userId)} assigned to ${sites.find((s) => s.id === a.siteId)!.name}.`);
  });
  users.filter((u) => u.id.startsWith('W-')).forEach((u, i) => {
    if (i % 5 === 0) log(new Date(u.registeredAt).getTime(), 'A-002', 'WORKER_CREATED', 'WORKER', u.id, null, { fullName: u.fullName, jobTitle: u.jobTitle }, `Worker ${u.fullName} registered.`);
  });
  const wInactive = users.find((u) => u.id === inactiveWorker)!;
  log(now - 9 * MS_DAY, 'A-002', 'WORKER_DEACTIVATED', 'WORKER', wInactive.id, { isActive: true }, { isActive: false }, `Worker ${wInactive.fullName} deactivated (contract ended).`);
  vehicles.forEach((v) => log(new Date(v.createdAt).getTime(), 'A-001', 'VEHICLE_CREATED', 'VEHICLE', v.id, null, { plate: v.plateNumber, make: v.make, model: v.model }, `Vehicle ${v.plateNumber} (${v.make} ${v.model}) added to the fleet.`));
  const s2 = sites[1];
  log(now - 16 * MS_DAY, 'A-001', 'GEOFENCE_CHANGED', 'GEOFENCE', s2.id, { lat: s2.geofence.lat, lng: s2.geofence.lng, radiusMeters: 500 }, { ...s2.geofence }, `Geofence radius for ${s2.name} widened from 500 m to ${s2.geofence.radiusMeters} m after pad extension.`);
  reports.filter((r) => r.status === 'REVIEWED').forEach((r) => log(new Date(r.reviewedAt!).getTime(), 'A-001', 'REPORT_REVIEWED', 'SHIFT_REPORT', r.id, { status: 'SUBMITTED' }, { status: 'REVIEWED' }, `Shift report ${r.shiftIdentifier} reviewed.`));
  alerts.filter((a) => a.status !== 'OPEN').forEach((a) => log(new Date(a.updatedAt).getTime(), 'A-001', 'MAINTENANCE_STATUS_CHANGED', 'MAINTENANCE_ALERT', a.id, { status: 'OPEN' }, { status: a.status }, `Maintenance alert ${a.id} moved to ${a.status.replace('_', ' ').toLowerCase()}.`));
  events.filter((e) => e.reviewedAt).forEach((e) => log(new Date(e.reviewedAt!).getTime(), 'A-001', 'EVENT_REVIEWED', 'FLAGGED_EVENT', e.id, { reviewStatus: 'NEW' }, { reviewStatus: e.reviewStatus }, `Flagged event ${e.id} marked ${e.reviewStatus.toLowerCase()}.`));
  audit.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  audit.forEach((a, i) => { a.id = `AUD-${String(i + 1).padStart(4, '0')}`; });
  counters['AUD'] = audit.length;
  // Sites and vehicles use literal ids in the seed; advance their counters so new records never collide.
  counters['SITE'] = sites.length;
  counters['VEH'] = vehicles.length;

  /* ---------- last-minute consistency pass ---------- */
  for (const r of attendance) r.insideGeofence = isInsideGeofence(r.checkInLocation, sites.find((s) => s.id === r.siteId)!.geofence);
  for (const s of sessions) if (s.status === 'COMPLETED') distanceDriven(s.startOdometerKm, s.endOdometerKm!);
  void shiftWindowAt; void siteDateKey;

  return {
    meta: { schemaVersion: SCHEMA_VERSION, seededAt: iso(now), anchor: iso(now), counters },
    roles, users, userRoles, faceEmbeddings, accounts, sites, assignments, attendance, reports, windows, vehicles, sessions, inspections, tripPoints, alerts, events, audit,
    prefs: { pageSize: 10, simulation: { enabled: true, intervalSec: 6 } },
  };
}
