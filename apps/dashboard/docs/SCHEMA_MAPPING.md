# Frontend models → future PostgreSQL schema

Frontend interfaces live in `src/types/models.ts`. Every interface maps to one table. IDs are strings in the dashboard
(`W-001`, `SITE-01`, `ATT-000123`); in PostgreSQL use `uuid` primary keys (or keep these human-readable codes in an extra
`code` column and expose the code as `id` in the API). Timestamps are `timestamptz` (UTC). Enums map to PostgreSQL `ENUM` types or `CHECK` constraints.

| Frontend model | Table | Notes |
|---|---|---|
| `User` | `users` | `password_hash` only in the backend (the dashboard's demo hash is never reused). `is_active`, `registered_at`, `last_login_at`. |
| `Role`, `UserRole` | `roles`, `user_roles` | Many-to-many. Dashboard roles: `ADMIN`, `SITE_LEADER`; mobile: `WORKER`, `DRIVER`. |
| `Account` (dashboard view) | derived from `users` + `user_roles` | Not a separate table in the backend. |
| `FaceEmbedding` | `face_embeddings` | `embedding` (bytea / pgvector) is **never** sent to the dashboard. The dashboard only receives `status`, `enrolled_at`, `model_version`, `quality_score`. |
| `Site` | `sites` | `lat double precision`, `lng double precision`, `radius_meters integer CHECK (radius_meters > 0)`; optionally add a PostGIS `geography(Point)` generated column. `status` enum, `created_by → users`. |
| `ShiftDefinition` | `shift_definitions` | One row per site (`site_id unique`). `shift_length_hours`, `first_shift_start time`, `regular_hours_per_shift numeric`, `report_grace_minutes`, `late_tolerance_minutes`. Site time zone should be stored on `sites.timezone` (the demo uses fixed UTC+2). |
| `SiteAssignment` | `site_assignments` | `UNIQUE (site_id, user_id) WHERE unassigned_at IS NULL`. `shift_group char(1)`. Keeps history via `unassigned_at`. |
| `AttendanceRecord` | `attendance_records` | `site_id`, `user_id`, `check_in_at`, `check_out_at`, `check_in_lat/lng`, `check_out_lat/lng`, `face_match`, `liveness`, `mock_location boolean`, `inside_geofence boolean`, `verification_status`, `check_out_verified boolean`, `synced_at`, `origin`. Hours/overtime are **computed** (view or query), not stored. |
| `ShiftReport` | `shift_reports` | `UNIQUE (site_id, shift_identifier)`. `progress_label/value/unit`, `manpower_on_site` (derived at submit time from verified attendance), `work_completed`, `status`, `review_*`, `origin`. |
| (arrays on `ShiftReport`) `equipment`, `incidents`, `hseEvents`, `delays`, `delayCauses`, `manpowerWorkerIds` | `report_equipment`, `report_items (kind, text)`, `report_manpower` | Normalised child tables (or `jsonb` columns if preferred). |
| `ReportAttachment` | `report_attachments` | `kind` (PHOTO / VOICE_NOTE), `object_key` in object storage, `duration_sec`. The API returns a signed URL as `url`. |
| `ReportWindow` | `report_windows` | `site_id`, `shift_identifier`, `window_start/end`, `report_id`, `missed_at`, `missed_event_id`. `state` is derived. A scheduled job should create windows and mark missed ones. |
| `Vehicle` | `vehicles` | `plate_number unique`, `status` enum, `current_site_id`, `assigned_driver_id`, `odometer_km numeric`, `fuel_level`, `last_known_lat/lng/at`, `is_active`. |
| `VehicleSession` | `vehicle_sessions` | `UNIQUE (vehicle_id) WHERE status = 'ACTIVE'` and `UNIQUE (driver_id) WHERE status = 'ACTIVE'` enforce custody. `start/end_odometer_km`, `CHECK (end_odometer_km >= start_odometer_km)`. |
| `Inspection` | `inspections` | `session_id`, `type` (PRE_TRIP / POST_TRIP), `odometer_km`, `fuel_level`, `warning_lights_on`, `existing_damage`, `issue_description`, `damage_checklist jsonb`, `reported_issues jsonb`. |
| `InspectionPhoto` | `inspection_photos` | `slot` enum, `object_key`. Binary data lives in object storage. |
| `TripPoint` | `trip_points` | `session_id`, `recorded_at`, `lat`, `lng`, `speed_kmh`. Index `(session_id, recorded_at)`. Stop writing when the session ends. |
| `MaintenanceAlert` | `maintenance_alerts` | `vehicle_id`, `reported_by`, `category`, `priority`, `status`, `inspection_id`, `resolution_details`, `resolved_at`. |
| `FlaggedEvent` | `flagged_events` + `event_review_notes` | `related_entity_type/id` polymorphic reference. Notes are append-only child rows. No DELETE. |
| `AuditLog` | `audit_logs` | `actor_id`, `action`, `entity_type`, `entity_id`, `previous_value jsonb`, `new_value jsonb`, `created_at`, `description`. Revoke UPDATE/DELETE from the application role (append-only). |

## Constraints worth enforcing in the database (not only in the UI)
```sql
ALTER TABLE sites ADD CONSTRAINT chk_geo CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180 AND radius_meters > 0);
CREATE UNIQUE INDEX one_active_session_per_vehicle ON vehicle_sessions (vehicle_id) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX one_active_session_per_driver  ON vehicle_sessions (driver_id)  WHERE status = 'ACTIVE';
ALTER TABLE vehicle_sessions ADD CONSTRAINT chk_odo CHECK (end_odometer_km IS NULL OR end_odometer_km >= start_odometer_km);
CREATE UNIQUE INDEX uq_report_per_window ON shift_reports (site_id, shift_identifier);
REVOKE UPDATE, DELETE ON audit_logs FROM app_role;
```
