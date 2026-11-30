# API Integration Guide (proposed contract for the Node.js backend)

These endpoints are **proposed interface contracts** derived from the dashboard's needs. They are **not** existing routes. The dashboard's
`src/api/*` modules already call them when `VITE_DATA_MODE=api`, but this has not been tested against a real server. Endpoints marked *(extra)* go beyond the
original list in the project brief and are needed by screens that exist in the dashboard.

## Conventions

* Base URL: `VITE_API_BASE_URL` (default `http://localhost:5000/api`). JSON bodies, UTF-8.
* **Auth:** `Authorization: Bearer <token>` on every request except `POST /auth/login`. The dashboard stores the token from the login response in `localStorage` (`sfa.session.v1`) and drops it on any `401`. Prefer httpOnly cookies in production and adapt `src/api/client.ts` accordingly.
* **Authorization is the backend's job.** Currently Admin and Site Leader have identical full access; reject any other role on dashboard routes.
* **Timestamps:** ISO-8601 UTC strings. **IDs:** strings.
* **Errors:** non-2xx with `{ "code": "VALIDATION_FAILED", "message": "Human readable", "details": { "fieldName": "message" } }`. The UI shows `message` and maps `details` onto form fields. Codes used by the mock: `VALIDATION_FAILED` (422), `CONFLICT` (409), `NOT_FOUND` (404), `UNAUTHENTICATED` / `INVALID_CREDENTIALS` (401), `ACCOUNT_DISABLED` (403).
* **Pagination:** list endpoints accept `page` (1-based) and `pageSize`, and return `{ items: T[], total, page, pageSize }`. The dashboard sometimes requests `pageSize=500` to fill pickers.

## Authentication

| Method & path | Body | Response |
|---|---|---|
| `POST /auth/login` | `{ email, password }` | `{ token, expiresAt, user: { id, accountId, fullName, email, role: "ADMIN" \| "SITE_LEADER" } }` |
| `POST /auth/logout` | none | `204` |
| `GET /auth/me` | none | `AuthUser` (same shape as `user` above) or `401` |

Return the same error for unknown user and wrong password. Hash passwords with argon2/bcrypt; the demo's SHA-256 is browser-only and must not be reused.

## Sites (geofences are served to the Flutter app from here)

| Method & path | Notes |
|---|---|
| `GET /sites` | Query: `search`, `status=ACTIVE\|INACTIVE`, `page`, `pageSize`. Each item: `{ id, code, name, locationLabel, description, geofence: { lat, lng, radiusMeters }, status, createdBy, createdByName, createdAt, updatedAt, shift: ShiftDefinition, assignedWorkerCount }`. **The mobile app should read `geofence` and `status` from this endpoint.** |
| `GET /sites/:id` | Site + `assignments: [{ id, siteId, userId, workerName, shiftGroup, assignedAt, ... }]` |
| `POST /sites` | `{ name, locationLabel, description, geofence, shift: { shiftLengthHours, firstShiftStart, regularHoursPerShift, reportGraceMinutes, lateToleranceMinutes }, workers: [{ userId, shiftGroup }] }` → `Site`. Create site, shift definition and assignments in one transaction. |
| `PUT /sites/:id` | Same body without `workers`. Compare old and new; write `SITE_UPDATED`, `GEOFENCE_CHANGED` (previous/new `{lat,lng,radiusMeters}`) and `SHIFT_DEFINITION_CHANGED` audit rows as applicable. |
| `PATCH /sites/:id/status` | `{ status }`. Refuse deactivation while workers are checked in or vehicle sessions are active (`409`). |
| `GET /sites/:id/assignments` | Active assignments. |
| `POST /sites/:id/assignments` | `{ workers: [{ userId, shiftGroup }] }` replaces the set of **workers** at the site (leaders untouched); returns `SiteDetail`. Audit each add/remove/group change. |
| `GET /sites/:id/history` *(extra)* | Audit rows for the site, its geofence, shift definition and assignments, newest first. |

Validation: `-90 ≤ lat ≤ 90`, `-180 ≤ lng ≤ 180`, `0 < radiusMeters ≤ 50000`, unique site name, shift length ∈ {4,6,8,12,24}, `regularHoursPerShift ≤ shiftLengthHours`.
Site creation belongs to the dashboard only; do **not** expose creation to the Site Leader mobile app.

## Workers

`GET /workers` (`search, active=active|inactive, siteId, enrollment, department`), `GET /workers/:id`, `POST /workers`, `PUT /workers/:id`,
`PATCH /workers/:id/status` `{ isActive }`, `PUT /workers/:id/assignments` *(extra)* `{ assignments: [{ siteId, shiftGroup }] }`.
Worker body: `{ fullName, employeeNumber, phone, email, jobTitle, department }`. Employee number and email must be unique (`422` with `details`).
Rows add `assignedSiteIds`, `assignedSiteNames`, `enrollmentStatus`, `currentStatus` (`ON_SITE|OFF_SITE|INACTIVE`). Never return face embeddings or photographs.

## Attendance

`GET /attendance` (`from`, `to` as dates, `workerId`, `siteId`, `status=COMPLETE|INCOMPLETE|FLAGGED`, `verification`, `search`, paging) →
`{ items: AttendanceRow[], total, page, pageSize, totals: { records, countedRecords, hours, overtime, missingCheckouts, unverified, flagged } }`.
`GET /attendance/:id`, `GET /attendance/workers/:id` (same shape as the list), `GET /attendance/summary?period=day|week|month&siteId&workerId&from&to` →
`[{ period, records, workers, hours, overtime, missingCheckouts, flagged }]`.

**Rules to implement server-side** (mirrored in `src/utils/calc.ts`):
* `hours = checkOutAt − checkInAt`, counted **only** when `verificationStatus = VERIFIED` and `checkOutVerified = true`; otherwise `hours = 0`.
* `overtime = max(0, hours − site.shift.regularHoursPerShift)`.
* `status`: `FLAGGED` if mock location, failed face/liveness or rejected; else `INCOMPLETE` if no verified check-out; else `COMPLETE`.
* Row extras: `workerName`, `siteName`, `hours`, `overtime`, `hoursCounted`, `hoursNote`, `status`, `distanceFromCentreM`.

## Shift reports

| Method & path | Notes |
|---|---|
| `GET /reports` | `siteId, status, search, incidentsOnly, equipmentFailuresOnly, from, to`, paging. Rows are `ShiftReport` + `siteName`, `submittedByName`, `hasIncident`, `hasEquipmentFailure`. |
| `GET /reports/:id`, `GET /reports/sites/:id` | Single report / reports of a site. |
| `GET /reports/windows` | `siteId, state=UPCOMING\|OPEN\|SUBMITTED\|MISSED` → `WindowRow[]` incl. `derivedManpower`, `graceEndsAt`. |
| `GET /reports/windows/:windowId/draft` *(extra)* | `{ window, manpowerWorkerIds, manpowerOnSite, suggestedEquipment, lastDepth }` |
| `POST /reports` | `{ windowId, workCompleted, progress: {label,value,unit}, equipment: [{name,condition,note}], incidents[], hseEvents[], delays[], delayCauses[], attachments[] }`. |
| `PUT /reports/:id/review` *(extra)* | `{ note? }` → marks `REVIEWED`. |
| `PUT /reports/:id` | Edit before review (optional). |

Server rules: the server **derives `manpowerOnSite`** from verified attendance overlapping the window (a client value must be ignored); `shiftIdentifier` = `<siteCode>-<YYYYMMDD of local window start>-<letter>`;
one report per window (`409` on duplicates); closed or not-yet-open windows cannot be submitted; non-operational equipment requires a note; delays require causes.
A scheduled job must create windows from each active site's shift definition and, once `windowEnd + reportGraceMinutes` passes with no report, mark the window `MISSED`, create a `MISSED_REPORTING_WINDOW` flagged event (`HIGH`) and an audit row.
Reports from the mobile app must be stored with `origin = MOBILE_APP`; the dashboard labels any other origin as demo data.
Attachments: upload binaries to object storage and return signed URLs in `attachments[].url`.

## Vehicles, sessions, inspections, trips

* `GET /vehicles` (`search,status,siteId,includeInactive`), `GET /vehicles/:id` (adds `sessions`, `driverHistory`, `inspections`, `alerts`), `POST /vehicles`, `PUT /vehicles/:id`, `PATCH /vehicles/:id/status` `{ status }`, `PATCH /vehicles/:id/active` *(extra)* `{ isActive }`.
* `GET /vehicle-sessions` (`vehicleId,driverId,status,search`), `GET /vehicle-sessions/:id`, `GET /vehicle-sessions/:id/inspections`, `GET /vehicle-sessions/:id/trips`, `GET /inspections` *(extra)*.
* `POST /vehicle-sessions` *(extra, normally called by the mobile app)* start: `{ vehicleId, driverId, siteId, startLocation, preTrip: { photos:[{slot,fileName}], odometerKm, fuelLevel, warningLightsOn, existingDamage, issueDescription } }`.
* `POST /vehicle-sessions/:id/release` *(extra)* end: `{ endLocation, finalOdometerKm, dashboardPhotoFileName, fuelLevel, damageChecklist, reportedIssues, issueCategory, issuePriority }` → `{ session, inspection, alert, distanceKm }`.

Server rules: a vehicle can be claimed only when `isActive` and `AVAILABLE` and has no active session; a driver can hold only one active vehicle (`409`; enforce with partial unique indexes);
pre-trip needs 4 exterior + 1 dashboard photo, odometer ≥ last reading, and a description if a warning light/damage is reported;
`distanceKm = finalOdometer − startOdometer`, **reject negative** (`422`); on release stop accepting trip points for the session, set the vehicle `AVAILABLE` and free the driver;
reported issues create a `MaintenanceAlert` (and a `REPORTED_VEHICLE_FAULT` event); a `CRITICAL` alert puts the vehicle `UNDER_MAINTENANCE`;
`IN_USE` can only be set by starting a session; `AVAILABLE` cannot be set while a HIGH/CRITICAL alert is unresolved.

## Maintenance alerts

`GET /maintenance-alerts` (`status, priority, category, vehicleId, search`), `POST /maintenance-alerts` `{ vehicleId, category, description, priority, inspectionId? }`,
`PATCH /maintenance-alerts/:id/status` `{ status, resolutionDetails? }` → `{ alert, vehicleStatusChange: { vehicleId, from, to } | null, note: string | null }`.
Flow is forward-only `OPEN → UNDER_REVIEW → IN_PROGRESS → RESOLVED`; resolving requires `resolutionDetails`. Vehicle effects: `IN_PROGRESS` (or HIGH/CRITICAL under review) moves an `AVAILABLE` vehicle to `UNDER_MAINTENANCE`; `RESOLVED` returns it to `AVAILABLE` when no other alert is open; an `OUT_OF_SERVICE` vehicle is left for manual change.

## Flagged events

`GET /flagged-events` (`type, severity, status, siteId, search`), `PATCH /flagged-events/:id/review` `{ status: NEW|IN_REVIEW|REVIEWED|RESOLVED, note? }`.
Forward-only; a note is required when moving to REVIEWED/RESOLVED if none exists; notes are append-only; resolved events cannot be reopened; **no DELETE endpoint**.
Types: `MOCK_LOCATION, FAILED_LIVENESS, MISSED_REPORTING_WINDOW, REPORTED_VEHICLE_FAULT, OUTSIDE_GEOFENCE, MISSING_CHECKOUT`.

## Audit logs

`GET /audit-logs` (`actorId, entityType, entityId, action, from, to, search`, paging) and `GET /audit-logs/facets` *(extra)* → `{ actions[], entityTypes[], actors[{id,name}] }`.
Append-only: no PUT/PATCH/DELETE. Required actions: `SITE_CREATED, SITE_UPDATED, GEOFENCE_CHANGED, SITE_ACTIVATED, SITE_DEACTIVATED, SHIFT_DEFINITION_CHANGED, WORKER_CREATED, WORKER_UPDATED, WORKER_ACTIVATED, WORKER_DEACTIVATED, WORKER_ASSIGNED, WORKER_UNASSIGNED, ASSIGNMENT_CHANGED, VEHICLE_CREATED, VEHICLE_UPDATED, VEHICLE_STATUS_CHANGED, VEHICLE_DEACTIVATED, REPORT_SUBMITTED, REPORT_REVIEWED, MAINTENANCE_ALERT_CREATED, MAINTENANCE_STATUS_CHANGED, EVENT_REVIEWED, ACCOUNT_CREATED, ACCOUNT_UPDATED, ACCOUNT_ACTIVATED, ACCOUNT_DEACTIVATED`.
Each row: `{ id, actorId, actorName, action, entityType, entityId, previousValue, newValue, timestamp, description }`.

## Accounts *(extra)*

`GET /accounts`, `POST /accounts` `{ fullName, email, role, password }`, `PUT /accounts/:id`, `PATCH /accounts/:id/status` `{ isActive }`, `POST /accounts/me/password` `{ current, next }`.
Never return password hashes. Refuse deactivating the last active admin or your own account.

## Dashboard aggregates *(extra)*

`GET /dashboard/overview` returns `OverviewStats` (see `src/types/api.ts`) and `GET /dashboard/live?siteId=` returns `LiveOperations`. If you prefer, compute these in the frontend from the list endpoints instead.
Definitions: *Present today* = distinct workers with a verified check-in on the site-local date; *Absent today* = active workers rostered (via shift group) in a shift that has started more than `lateToleranceMinutes` ago with no verified check-in in it; *Pending reports* = open windows; *Flagged events* = events in `NEW` or `IN_REVIEW`.

## Things that exist only in mock mode

Demo credentials and reset, **Reset demo data**, simulation tick, simulated check-in/out, "Simulate missed deadline", and storing file names instead of files. These functions throw or no-op when `VITE_DATA_MODE=api`.

## Switching over: checklist

1. Implement the endpoints above (start with auth, sites, workers, attendance).
2. Set `VITE_DATA_MODE=api` and `VITE_API_BASE_URL`; rebuild.
3. Enable CORS for the dashboard origin on the backend.
4. Replace `localStorage` token storage with httpOnly cookies if desired (edit `src/api/client.ts` and `src/hooks/useAuth.tsx`).
5. Re-run `npm test` (mock mode) to confirm the rules above still hold, then write backend contract tests for the same rules.
