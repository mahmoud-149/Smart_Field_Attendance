import type {
  AttendanceRecord, AttendanceStatus, EnrollmentStatus, FlaggedEvent, FlaggedEventType, FuelLevel, GeoPoint, Geofence, Inspection, MaintenanceAlert,
  MaintenanceCategory, MaintenanceStatus, Priority, ReportStatus, ReviewStatus, ReportWindow, Severity, ShiftDefinition, ShiftReport, Site, SiteAssignment,
  VehicleStatus, VerificationStatus, Vehicle, VehicleSession, Worker, EquipmentItem, AuditLog, SessionStatus, TripPoint,
} from './models';

export interface PageQuery { page?: number; pageSize?: number }

/* ---------- auth ---------- */
export interface LoginInput { email: string; password: string }
export interface AuthUser { id: string; accountId: string; fullName: string; email: string; role: 'ADMIN' | 'SITE_LEADER' }
export interface LoginResult { token: string; expiresAt: string; user: AuthUser }

/* ---------- workers ---------- */
export interface WorkerQuery extends PageQuery { search?: string; active?: 'active' | 'inactive'; siteId?: string; enrollment?: EnrollmentStatus; department?: string }
export interface WorkerInput { fullName: string; employeeNumber: string; phone: string; email: string; jobTitle: string; department: string }
export interface AssignmentInput { siteId: string; shiftGroup: string }
export interface WorkerRow extends Worker { assignedSiteIds: string[]; assignedSiteNames: string[]; currentStatus: 'ON_SITE' | 'OFF_SITE' | 'INACTIVE' }
export interface WorkerDetail extends WorkerRow { assignments: SiteAssignment[] }

/* ---------- sites ---------- */
export interface SiteQuery extends PageQuery { search?: string; status?: 'ACTIVE' | 'INACTIVE' }
export interface SiteInput {
  name: string; locationLabel: string; description: string; geofence: Geofence;
  shift: Pick<ShiftDefinition, 'shiftLengthHours' | 'firstShiftStart' | 'regularHoursPerShift' | 'reportGraceMinutes' | 'lateToleranceMinutes'>;
}
export interface SiteCreateInput extends SiteInput { workers: { userId: string; shiftGroup: string }[] }
export interface SiteRow extends Site { assignedWorkerCount: number; createdByName: string }
export interface SiteWorkerAssignment { userId: string; shiftGroup: string }
export interface SiteDetail extends SiteRow { assignments: (SiteAssignment & { workerName: string })[] }

/* ---------- attendance ---------- */
export interface AttendanceQuery extends PageQuery {
  from?: string; to?: string; workerId?: string; siteId?: string; status?: AttendanceStatus; verification?: VerificationStatus; search?: string;
}
export interface AttendanceRow extends AttendanceRecord {
  workerName: string; siteName: string; hours: number; overtime: number; hoursCounted: boolean; hoursNote: string; status: AttendanceStatus; distanceFromCentreM: number;
}
export interface AttendanceTotals { records: number; countedRecords: number; hours: number; overtime: number; missingCheckouts: number; unverified: number; flagged: number }
export interface AttendanceListResult extends Page2<AttendanceRow> { totals: AttendanceTotals }
export interface Page2<T> { items: T[]; total: number; page: number; pageSize: number }
export type SummaryPeriod = 'day' | 'week' | 'month';
export interface AttendanceSummaryRow { period: string; records: number; workers: number; hours: number; overtime: number; missingCheckouts: number; flagged: number }
export interface AttendanceSummaryQuery { period: SummaryPeriod; siteId?: string; workerId?: string; from?: string; to?: string }

/* ---------- reports ---------- */
export interface ReportQuery extends PageQuery { siteId?: string; status?: ReportStatus; search?: string; incidentsOnly?: boolean; equipmentFailuresOnly?: boolean; from?: string; to?: string }
export interface ReportRow extends ShiftReport { siteName: string; submittedByName: string | null; hasIncident: boolean; hasEquipmentFailure: boolean }
export interface WindowQuery { siteId?: string; state?: ReportWindow['state'] }
export interface WindowRow extends ReportWindow { siteName: string; graceEndsAt: string; derivedManpower: number; derivedManpowerIds: string[] }
export interface ReportDraft { window: WindowRow; manpowerWorkerIds: string[]; manpowerOnSite: number; suggestedEquipment: EquipmentItem[]; lastDepth: number | null }
export interface ReportSubmitInput {
  windowId: string; workCompleted: string; progress: { label: string; value: number; unit: string }; equipment: EquipmentItem[]; incidents: string[]; hseEvents: string[];
  delays: string[]; delayCauses: string[]; attachments?: { kind: 'PHOTO' | 'VOICE_NOTE'; fileName: string; durationSec?: number | null }[];
}
export interface ReportOverview { open: number; submittedToday: number; missed: number; incidents: number; equipmentFailures: number; awaitingReview: number }

/* ---------- fleet ---------- */
export interface VehicleQuery extends PageQuery { search?: string; status?: VehicleStatus; siteId?: string; includeInactive?: boolean }
export interface VehicleInput { plateNumber: string; vehicleType: string; make: string; model: string; year: number; odometerKm: number; fuelLevel: FuelLevel; currentSiteId: string | null }
export interface VehicleRow extends Vehicle {
  assignedDriverName: string | null; currentSiteName: string | null; lastInspectionAt: string | null; maintenanceStatus: 'NONE' | MaintenanceStatus; openAlerts: number;
}
export interface VehicleDetail extends VehicleRow { sessions: VehicleSessionRow[]; driverHistory: { driverId: string; driverName: string; sessions: number; lastUsedAt: string }[]; inspections: Inspection[]; alerts: MaintenanceAlert[] }

export interface SessionQuery extends PageQuery { vehicleId?: string; driverId?: string; status?: SessionStatus; search?: string }
export interface VehicleSessionRow extends VehicleSession { plateNumber: string; driverName: string; distanceKm: number | null; durationMs: number | null; siteName: string | null }
export interface InspectionInput {
  photos: { slot: 'FRONT' | 'REAR' | 'LEFT' | 'RIGHT' | 'DASHBOARD'; fileName: string }[];
  odometerKm: number; fuelLevel: FuelLevel; warningLightsOn: boolean; existingDamage: boolean; issueDescription?: string;
}
export interface StartSessionInput { vehicleId: string; driverId: string; siteId?: string | null; startLocation: GeoPoint; preTrip: InspectionInput }
export interface EndSessionInput {
  sessionId: string; endLocation: GeoPoint; finalOdometerKm: number; dashboardPhotoFileName: string; fuelLevel: FuelLevel;
  damageChecklist: { area: string; damaged: boolean }[]; reportedIssues: string[]; issueCategory?: MaintenanceCategory; issuePriority?: Priority;
}
export interface EndSessionResult { session: VehicleSessionRow; inspection: Inspection; alert: MaintenanceAlert | null; distanceKm: number }

/* ---------- maintenance ---------- */
export interface MaintenanceQuery extends PageQuery { vehicleId?: string; status?: MaintenanceStatus; priority?: Priority; category?: MaintenanceCategory; search?: string }
export interface MaintenanceRow extends MaintenanceAlert { plateNumber: string; reportedByName: string }
export interface MaintenanceCreateInput { vehicleId: string; category: MaintenanceCategory; description: string; priority: Priority; inspectionId?: string | null }
export interface MaintenanceStatusInput { status: MaintenanceStatus; resolutionDetails?: string }
export interface MaintenanceStatusResult { alert: MaintenanceRow; vehicleStatusChange: { vehicleId: string; from: VehicleStatus; to: VehicleStatus } | null; note: string | null }

/* ---------- flagged events ---------- */
export interface EventQuery extends PageQuery { type?: FlaggedEventType; severity?: Severity; status?: ReviewStatus; siteId?: string; search?: string }
export interface EventRow extends FlaggedEvent { workerName: string | null; siteName: string | null; plateNumber: string | null }
export interface EventReviewInput { status: ReviewStatus; note?: string }

/* ---------- audit ---------- */
export interface AuditQuery extends PageQuery { actorId?: string; entityType?: AuditLog['entityType']; entityId?: string; action?: string; from?: string; to?: string; search?: string }

/* ---------- accounts ---------- */
export interface AccountRow { id: string; userId: string; fullName: string; email: string; role: 'ADMIN' | 'SITE_LEADER'; isActive: boolean; lastLoginAt: string | null; createdAt: string }
export interface AccountInput { fullName: string; email: string; role: 'ADMIN' | 'SITE_LEADER'; password?: string }

/* ---------- dashboard ---------- */
export interface OverviewStats {
  generatedAt: string;
  cards: {
    totalWorkers: number; activeWorkers: number; presentToday: number; absentToday: number; activeSites: number; activeVehicles: number; vehiclesInUse: number;
    pendingReports: number; openMaintenance: number; flaggedEvents: number;
  };
  attendanceTrend: { date: string; present: number; flagged: number; incomplete: number }[];
  workforceBySite: { site: string; workers: number }[];
  statusDistribution: { name: string; value: number }[];
  workingHours: { date: string; hours: number }[];
  overtime: { site: string; overtime: number }[];
  vehicleUtilization: { vehicle: string; sessions: number; km: number }[];
  maintenanceByStatus: { name: string; value: number }[];
  recentAttendance: AttendanceRow[];
  latestReports: ReportRow[];
  recentEvents: EventRow[];
  vehicleStatus: { status: VehicleStatus; count: number }[];
  activeSites: SiteRow[];
  pendingActions: { id: string; kind: string; label: string; to: string; severity: Severity }[];
}

export interface LiveSiteStatus {
  site: Site; present: AttendanceRow[]; checkedOut: AttendanceRow[]; checkedInCount: number; checkedOutCount: number; incomplete: AttendanceRow[]; lastSyncAt: string | null; currentWindow: WindowRow | null;
}
export interface LiveVehicle { vehicle: VehicleRow; session: VehicleSessionRow | null; position: (GeoPoint & { at: string }) | null; trail: TripPoint[] }
export interface LiveOperations { generatedAt: string; sites: LiveSiteStatus[]; vehicles: LiveVehicle[]; simulated: boolean }

/* ---------- misc ---------- */
export interface HealthStatus { mode: 'mock' | 'api'; apiBaseUrl: string; reachable: boolean | null; message: string }
