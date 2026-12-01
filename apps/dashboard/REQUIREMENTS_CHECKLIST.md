# Requirements Checklist (derived from the Master Prompt)

Legend: `[x]` implemented AND verified by an automated test or the build · `[~]` implemented, but only render-tested or not verifiable in the build sandbox (needs a browser or a Google Maps key) · `[ ]` not done
Verification was done with Vitest (logic through the API layer + React Testing Library UI tests) and `tsc`/`vite build`. No real browser was available. See DEVELOPMENT_PROGRESS.md.

## S1–S2 Context and business decisions
- [x] S2.1 Admin creates/manages sites from dashboard (map click or search, lat/lng, radius, circle, name/info, assign workers, shift definition, save + activate)
- [x] S2.2 Coordinates + radius stored as structured data, exposed via API layer (`GET /sites`) for Flutter
- [x] S2.3 No site creation from Site Leader mobile app (documented)
- [x] S2.4 Edit site, change geofence, assign/unassign workers, activate/deactivate, view site attendance + reports, site modification history
- [x] S2.5 Audit entry for every site create / modify / activate / deactivate
- [x] S2.6 Only Admin and Site Leader accounts; both full access; must authenticate; protected routes; sessions; no fake security; backend-ready auth structure; seeded demo accounts

## S3 Tech stack
- [x] S3.1 React + Vite + TypeScript + Tailwind + React Router + Recharts + Axios + TanStack Query + RHF + Zod + Lucide
- [~] S3.2 Google Maps JS API: markers, circles, interaction, selection, geofence; env key; setup guide; missing-key state (no crash, no pretending)
- [x] S3.3 Component architecture, centralized API services, separate models, separate mock data/services, central config, reusable hooks, error handling

## S4 Design / UX
- [~] S4.1 English only, enterprise layout, responsive, collapsible sidebar, top bar, light + dark
- [~] S4.2 Tables, interactive cards, search + filter, pagination, status indicators, confirm dialogs, toasts, loading / empty / error states, validation, accessible controls
- [x] S4.3 Sidebar with the 13 specified items

## S5 Modules
### A Overview
- [x] 10 summary cards computed from data
- [x] 7 charts computed from data (attendance trend, workforce by site, status distribution, working hours, overtime, vehicle utilization, maintenance by status)
- [~] Recent attendance, latest reports, recent flagged, vehicle status, active sites, pending actions
- [x] Stats update when data changes
### B Live Operations
- [~] Active sites, present workers, checked in/out, incomplete records, vehicle status, active sessions, last location, last sync
- [~] Site selector + filters, map with sites/geofences/vehicles
- [~] Simulation labelled DEMO / SIMULATED; configurable; disableable
### C Sites & Geofences
- [x] Site list table with all 11 columns
- [~] 15-step creation workflow (form + map + radius + assign + shift rules + review + save + toast + refresh)
- [~] Site details page (info, map, geofence, workforce, attendance, hours, reports, incidents, activity history)
- [x] Create / read / update / deactivate / reactivate / assignment management
- [x] Coordinate + radius validation
- [x] Geofence change audit with previous and new values
### D Workforce
- [x] Workers table with 11 columns
- [~] Worker details (personal, employment, sites, attendance, hours, overtime, site reports, flagged events, face enrollment status)
- [x] CRUD, activate/deactivate, multi-site assignment, remove assignment
- [x] No photographs/biometrics in mock data
### E Attendance
- [x] Records with 14 columns; filters (date, worker, site, attendance status, verification status)
- [x] Hours = verified check-out − verified check-in; overtime from site shift definition
- [x] Incomplete / unverified excluded; missing check-outs handled separately
- [~] Daily / weekly / monthly views; per-worker and per-site history; export (CSV); detail view
### F Shift Reports
- [x] Overview, archive, details, window monitoring, missing report alerts, incident reports, equipment failure reports
- [x] All 18 report fields; manpower derived from verified attendance; shift id auto-generated from schedule
- [x] Submit workflow w/ timestamp + site/window association; chronological archive
- [x] Missed window → missed-report alert + flagged event
- [x] Demo reports/windows; search/filter/attachments/status; demo data labelled as demo (never presented as real mobile submission)
### G Fleet
- [x] Vehicles list (12 columns), 4 statuses, details (9 sections), CRUD, status update, deactivate
- [x] Prevent invalid states (double claim)
### H Trips & Inspections
- [x] Vehicle sessions (9 fields); pre-trip (4 exterior + dashboard photo + odometer + fuel + warning lights + damage + description)
- [x] Post-trip (final odometer + dashboard photo + damage checklist + issues + timestamp)
- [x] Inspection history + photos when available; distance = final − initial, reject negative
- [x] Trip points tied to session, stop on release; realistic mock trip points on map
### I Maintenance
- [x] Alert table (10 fields), 6 categories, 4 statuses, workflow incl. auto-alert from post-trip inspection, resolution record, vehicle status update
### J Flagged Events
- [x] 4+ event types, 9 fields, details, review notes, mark reviewed, resolve, never delete
### K Audit Logs
- [x] All listed action types recorded; 9 fields; append-only (no delete)
### L Administration and Settings
- [x] Accounts list/add/edit/activate/deactivate, reset demo credentials, role display, profile
- [x] Theme, preferences, demo reset, simulation controls, API config status, app info

## S6 Mock database
- [~] Dataset volumes: 30 workers, 3 sites, 8 vehicles, 4 accounts, ≥100 attendance, ≥15 reports, ≥15 sessions, ≥20 inspections, ≥8 alerts, ≥10 flagged, audit logs
- [x] 10 referential integrity rules (enforced by an automated test)
- [x] localStorage persistence, first-launch seeding, reset, deterministic seed, CRUD, stats update, repositories separate from UI

## S7 API-first
- [x] Folder structure per spec; `VITE_DATA_MODE=mock|api`; Axios in api mode; endpoint contracts; no mock logic in UI; docs state proposed contracts and that backend is not integrated

## S8 Data model
- [x] 18 entities typed; relationships; mapping doc to PostgreSQL

## S9 Auth
- [x] Demo login, both roles full access, protected routes, validation, session persistence, logout, no plaintext passwords (hashed), documented as demo only

## S10 Functional completeness
- [~] Every visible control works; no decorative buttons / fake loading / static charts

## S11 Testing
- [x] Vitest: unit + integration for the 10 workflows at repository/service level
- [x] React Testing Library: login, protected routes, forms
- [~] Playwright specs written (browsers may not be installable in the build sandbox — see progress file)
- [~] Empty states, invalid forms, duplicates, invalid refs, API errors, missing Maps key, responsive

## S13–S14 Delivery
- [x] DEVELOPMENT_PROGRESS.md, README.md, API_INTEGRATION_GUIDE.md, .env.example, schema-mapping doc
- [x] `npm run build` passes; final requirement-by-requirement comparison
