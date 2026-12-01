import type {
  Account, AppPreferences, AttendanceRecord, AuditLog, FaceEmbedding, FlaggedEvent, Inspection, MaintenanceAlert, ReportWindow,
  Role, ShiftReport, Site, SiteAssignment, TripPoint, User, UserRole, Vehicle, VehicleSession,
} from './models';

/** Persisted shape of a reporting window. `state` is derived at read time, never stored. */
export type StoredWindow = Omit<ReportWindow, 'state'> & { missedAt: string | null; missedEventId: string | null };

export interface DbState {
  meta: {
    schemaVersion: number;
    seededAt: string;
    /** Anchor instant ("now" at seeding). Seed content is generated relative to this. */
    anchor: string;
    counters: Record<string, number>;
  };
  roles: Role[];
  users: User[];
  userRoles: UserRole[];
  faceEmbeddings: FaceEmbedding[];
  accounts: Account[];
  sites: Site[];
  assignments: SiteAssignment[];
  attendance: AttendanceRecord[];
  reports: ShiftReport[];
  windows: StoredWindow[];
  vehicles: Vehicle[];
  sessions: VehicleSession[];
  inspections: Inspection[];
  tripPoints: TripPoint[];
  alerts: MaintenanceAlert[];
  events: FlaggedEvent[];
  audit: AuditLog[];
  prefs: AppPreferences;
}

export const SCHEMA_VERSION = 1;
