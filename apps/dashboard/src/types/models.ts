/**
 * Frontend domain models. Each interface maps to one PostgreSQL table
 * (see docs/SCHEMA_MAPPING.md). IDs are strings (UUID-compatible in api mode).
 * Timestamps are ISO-8601 strings in UTC. Nullable DB columns are `| null`.
 */

export type ISODate = string;

/* ---------- Identity ---------- */
export type RoleName = 'ADMIN' | 'SITE_LEADER' | 'WORKER' | 'DRIVER';

export interface Role {
  id: string;
  name: RoleName;
  description: string;
}

export interface User {
  id: string;
  fullName: string;
  email: string;
  employeeNumber: string;
  phone: string;
  jobTitle: string;
  department: string;
  isActive: boolean;
  /** Demo-only: SHA-256 hash of the password. Never stored in plaintext. Not used in api mode. */
  passwordHash?: string;
  registeredAt: ISODate;
  lastLoginAt: ISODate | null;
}

export interface UserRole {
  userId: string;
  roleId: string;
}

export type EnrollmentStatus = 'ENROLLED' | 'PENDING' | 'RE_ENROLL_REQUIRED' | 'NOT_ENROLLED';

/** Metadata only. The real system stores embeddings; the dashboard never holds photos or vectors. */
export interface FaceEmbedding {
  id: string;
  userId: string;
  status: EnrollmentStatus;
  enrolledAt: ISODate | null;
  modelVersion: string | null;
  qualityScore: number | null;
}

/** Convenience view: a worker is a user holding the WORKER role. */
export interface Worker extends User {
  roles: RoleName[];
  enrollmentStatus: EnrollmentStatus;
}

/** Dashboard account (Admin or Site Leader). Credentials only exist in mock mode. */
export interface Account {
  id: string;
  userId: string;
  role: 'ADMIN' | 'SITE_LEADER';
  fullName: string;
  email: string;
  isActive: boolean;
  passwordHash: string;
  lastLoginAt: ISODate | null;
  createdAt: ISODate;
}

/* ---------- Sites ---------- */
export type SiteStatus = 'ACTIVE' | 'INACTIVE';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Geofence extends GeoPoint {
  radiusMeters: number;
}

export interface ShiftDefinition {
  id: string;
  siteId: string;
  /** Length of one reporting window / shift, in hours (spec: 12). */
  shiftLengthHours: number;
  /** "HH:mm" local site time when shift A begins. Shift B starts shiftLengthHours later. */
  firstShiftStart: string;
  /** Scheduled hours per worker per shift; anything verified beyond this is overtime. */
  regularHoursPerShift: number;
  /** Minutes after window close before a missed-report alert fires. */
  reportGraceMinutes: number;
  /** Minutes after shift start considered on time. */
  lateToleranceMinutes: number;
}

export interface Site {
  id: string;
  code: string;
  name: string;
  locationLabel: string;
  description: string;
  geofence: Geofence;
  status: SiteStatus;
  createdBy: string;
  createdAt: ISODate;
  updatedAt: ISODate;
  shift: ShiftDefinition;
}

export interface SiteAssignment {
  id: string;
  siteId: string;
  userId: string;
  /** Rota group within the site's shift schedule (matches the shift letter, e.g. "A" or "B"). */
  shiftGroup: string;
  assignedAt: ISODate;
  unassignedAt: ISODate | null;
  assignedBy: string;
}

/* ---------- Attendance ---------- */
export type CheckStatus = 'PASSED' | 'FAILED' | 'NOT_CHECKED';
export type VerificationStatus = 'VERIFIED' | 'REJECTED' | 'PENDING_REVIEW';
export type AttendanceStatus = 'COMPLETE' | 'INCOMPLETE' | 'FLAGGED';

export interface AttendanceRecord {
  id: string;
  userId: string;
  siteId: string;
  checkInAt: ISODate;
  checkOutAt: ISODate | null;
  checkInLocation: GeoPoint;
  checkOutLocation: GeoPoint | null;
  faceMatch: CheckStatus;
  liveness: CheckStatus;
  mockLocation: boolean;
  insideGeofence: boolean;
  verificationStatus: VerificationStatus;
  /** True when the check-out leg was verified. Hours count only when both legs are verified. */
  checkOutVerified: boolean;
  syncedAt: ISODate;
  /** Always 'DEMO_SEED' or 'DASHBOARD_DEMO' in mock mode, so demo data is never mistaken for a real device. */
  origin: DataOrigin;
}

export type DataOrigin = 'DEMO_SEED' | 'DASHBOARD_DEMO' | 'MOBILE_APP';

/* ---------- Shift reports ---------- */
export type ReportStatus = 'SUBMITTED' | 'REVIEWED' | 'MISSED' | 'OPEN';
export type EquipmentCondition = 'OPERATIONAL' | 'DEGRADED' | 'FAILED';

export interface EquipmentItem {
  name: string;
  condition: EquipmentCondition;
  note: string;
}

export interface ReportAttachment {
  id: string;
  reportId: string;
  kind: 'PHOTO' | 'VOICE_NOTE';
  fileName: string;
  /** In api mode this is an object-storage URL. Mock mode keeps no binary payload. */
  url: string | null;
  durationSec: number | null;
  placeholder: boolean;
}

export interface ReportWindow {
  id: string;
  siteId: string;
  shiftIdentifier: string;
  windowStart: ISODate;
  windowEnd: ISODate;
  reportId: string | null;
  /** Derived at read time: OPEN | SUBMITTED | MISSED | UPCOMING */
  state: 'UPCOMING' | 'OPEN' | 'SUBMITTED' | 'MISSED';
}

export interface ShiftReport {
  id: string;
  siteId: string;
  shiftIdentifier: string;
  windowStart: ISODate;
  windowEnd: ISODate;
  submittedAt: ISODate | null;
  submittedBy: string | null;
  workCompleted: string;
  progressMetric: { label: string; value: number; unit: string };
  /** Count of distinct verified workers during the window (derived, not typed in). */
  manpowerOnSite: number;
  manpowerWorkerIds: string[];
  equipment: EquipmentItem[];
  incidents: string[];
  hseEvents: string[];
  delays: string[];
  delayCauses: string[];
  status: ReportStatus;
  reviewNote: string | null;
  reviewedBy: string | null;
  reviewedAt: ISODate | null;
  origin: DataOrigin;
  attachments: ReportAttachment[];
}

/* ---------- Fleet ---------- */
export type VehicleStatus = 'AVAILABLE' | 'IN_USE' | 'UNDER_MAINTENANCE' | 'OUT_OF_SERVICE';
export type FuelLevel = 'EMPTY' | 'QUARTER' | 'HALF' | 'THREE_QUARTERS' | 'FULL';

export interface Vehicle {
  id: string;
  plateNumber: string;
  vehicleType: string;
  make: string;
  model: string;
  year: number;
  status: VehicleStatus;
  currentSiteId: string | null;
  assignedDriverId: string | null;
  odometerKm: number;
  fuelLevel: FuelLevel;
  lastKnownLocation: (GeoPoint & { at: ISODate }) | null;
  isActive: boolean;
  createdAt: ISODate;
}

export type SessionStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export interface VehicleSession {
  id: string;
  vehicleId: string;
  driverId: string;
  siteId: string | null;
  startedAt: ISODate;
  endedAt: ISODate | null;
  startLocation: GeoPoint;
  endLocation: GeoPoint | null;
  startOdometerKm: number;
  endOdometerKm: number | null;
  status: SessionStatus;
  origin: DataOrigin;
}

export type InspectionType = 'PRE_TRIP' | 'POST_TRIP';

export interface InspectionPhoto {
  id: string;
  inspectionId: string;
  slot: 'FRONT' | 'REAR' | 'LEFT' | 'RIGHT' | 'DASHBOARD';
  fileName: string;
  /** Null in mock mode: no real images are bundled. UI shows a labelled placeholder. */
  url: string | null;
  placeholder: boolean;
}

export interface Inspection {
  id: string;
  sessionId: string;
  vehicleId: string;
  type: InspectionType;
  performedAt: ISODate;
  odometerKm: number;
  fuelLevel: FuelLevel | null;
  warningLightsOn: boolean | null;
  existingDamage: boolean | null;
  issueDescription: string | null;
  damageChecklist: { area: string; damaged: boolean }[];
  reportedIssues: string[];
  photos: InspectionPhoto[];
}

export interface TripPoint {
  id: string;
  sessionId: string;
  recordedAt: ISODate;
  lat: number;
  lng: number;
  speedKmh: number | null;
}

/* ---------- Maintenance & events ---------- */
export type MaintenanceCategory =
  | 'ENGINE_PROBLEM'
  | 'TIRE_DAMAGE'
  | 'BRAKE_PROBLEM'
  | 'WARNING_LIGHT'
  | 'MECHANICAL_ISSUE'
  | 'OTHER';
export type MaintenanceStatus = 'OPEN' | 'UNDER_REVIEW' | 'IN_PROGRESS' | 'RESOLVED';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface MaintenanceAlert {
  id: string;
  vehicleId: string;
  reportedBy: string;
  category: MaintenanceCategory;
  description: string;
  reportedAt: ISODate;
  priority: Priority;
  status: MaintenanceStatus;
  inspectionId: string | null;
  resolutionDetails: string | null;
  resolvedAt: ISODate | null;
  updatedAt: ISODate;
}

export type FlaggedEventType =
  | 'MOCK_LOCATION'
  | 'FAILED_LIVENESS'
  | 'MISSED_REPORTING_WINDOW'
  | 'REPORTED_VEHICLE_FAULT'
  | 'OUTSIDE_GEOFENCE'
  | 'MISSING_CHECKOUT';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type ReviewStatus = 'NEW' | 'IN_REVIEW' | 'REVIEWED' | 'RESOLVED';

export interface FlaggedEvent {
  id: string;
  type: FlaggedEventType;
  workerId: string | null;
  siteId: string | null;
  vehicleId: string | null;
  occurredAt: ISODate;
  description: string;
  severity: Severity;
  reviewStatus: ReviewStatus;
  relatedEntityType: 'ATTENDANCE_RECORD' | 'SHIFT_REPORT' | 'REPORT_WINDOW' | 'MAINTENANCE_ALERT' | 'INSPECTION' | null;
  relatedEntityId: string | null;
  reviewNotes: { id: string; at: ISODate; by: string; text: string }[];
  reviewedBy: string | null;
  reviewedAt: ISODate | null;
}

/* ---------- Audit ---------- */
export type AuditEntityType =
  | 'SITE'
  | 'GEOFENCE'
  | 'SHIFT_DEFINITION'
  | 'WORKER'
  | 'SITE_ASSIGNMENT'
  | 'VEHICLE'
  | 'SHIFT_REPORT'
  | 'MAINTENANCE_ALERT'
  | 'FLAGGED_EVENT'
  | 'ACCOUNT'
  | 'SESSION'
  | 'INSPECTION'
  | 'SYSTEM';

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  previousValue: unknown | null;
  newValue: unknown | null;
  timestamp: ISODate;
  description: string;
}

/* ---------- App settings (mock-mode only) ---------- */
export interface SimulationSettings {
  enabled: boolean;
  intervalSec: number;
}

export interface AppPreferences {
  pageSize: number;
  simulation: SimulationSettings;
}

/* ---------- API envelope ---------- */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
