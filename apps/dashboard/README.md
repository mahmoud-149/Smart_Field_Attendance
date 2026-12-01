# Smart Field Attendance & Workforce Verification System: Administrative Dashboard (Module D)

React + Vite + TypeScript admin dashboard for a company running remote drilling sites. It works today against a **local mock database**
(browser `localStorage`) and is structured so it can be pointed at the future Node.js REST API without being rebuilt.

> **Honest status.** Everything described below is implemented and covered by automated tests that ran green in the build environment
> (70 Vitest tests, TypeScript strict type-check, production build). Three things could **not** be verified there: the live Google Maps
> map (needs your API key), the Playwright end-to-end specs (no browser could be downloaded), and visual/responsive appearance in a real
> browser. See [Known limitations](#known-limitations).

## Install and run (Windows)

Requirements: **Node.js 18 or newer** (https://nodejs.org) and npm.

```powershell
cd smart-field-attendance-dashboard
npm install
copy .env.example .env      # then edit .env if you want a Google Maps key
npm run dev                 # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 5173 |
| `npm run build` | Type-check, then production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | TypeScript only |
| `npm test` | Vitest: unit, integration and UI tests (70 tests) |
| `npm run test:e2e` | Playwright specs (first run: `npx playwright install chromium`) |

## Demo login (demo-only credentials)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@sfa.demo` | `Admin@12345` |
| Admin | `dalia.mansour@sfa.demo` | `Admin@12345` |
| Site Leader | `hossam.leader@sfa.demo` | `Leader@12345` |
| Site Leader | `tarek.leader@sfa.demo` | `Leader@12345` |

Both roles have **full access** to every page (approved business rule). The login page lists these accounts in mock mode.
Passwords are stored only as salted SHA-256 hashes and compared in the browser. **This is a demo simulation, not production authentication.**
In api mode the backend must authenticate and authorize every request: frontend route protection is not security.

## Google Maps setup

1. In Google Cloud Console create a project and enable billing (Maps has a free monthly credit).
2. Enable **Maps JavaScript API** and **Places API** (used for place search in the geofence picker).
3. Create an API key. Under *Application restrictions* choose *HTTP referrers* and add `http://localhost:5173/*` (and your production domain later). Under *API restrictions* limit it to the two APIs above.
4. Put it in `.env` (never commit it):
   ```
   VITE_GOOGLE_MAPS_API_KEY=your_key_here
   ```
5. Restart `npm run dev` (Vite reads env at start-up).

Without a key the dashboard shows a clear **"Google Maps is not configured"** panel wherever a map would appear. Nothing crashes and nothing pretends to be a map;
on the site form you can still type latitude, longitude and radius by hand. If Google rejects the key you get an explicit error panel with the reason.

## What is implemented

All 13 sidebar sections:

1. **Overview**: 10 summary cards and 7+ charts computed from the live data (they change when data changes), recent attendance, latest reports, flagged events, vehicle status, active sites, pending actions.
2. **Live Operations**: per-site presence, check-in/out counts, incomplete records, last sync, vehicle sessions and last location, site selector and vehicle filter, map with geofences, simulation clearly labelled **DEMO / SIMULATED** and switchable in Settings (never runs in api mode).
3. **Sites & Geofences**: list with the 11 required columns, 5-step creation wizard (details → map click/search/drag + radius slider with live circle → workers → shift rules → review), detail page (map, geofence, workforce with assignment manager, attendance & hours, reports, incidents, modification history, mobile payload preview), edit, activate/deactivate with confirmation. Geofence changes are audited with previous and new values.
4. **Workforce**: 11-column table, filters, CRUD, activate/deactivate, multi-site assignment with shift groups, details (profile, sites, attendance, hours & overtime, site reports, flagged events, face-enrollment **status only**: no biometrics or photos are stored).
5. **Attendance**: all required fields, five filters, daily/weekly/monthly views, per-worker and per-site history, CSV export, detail dialog. Hours = verified check-out − verified check-in; overtime uses the site's shift definition; incomplete and unverified records add no hours and missing check-outs are counted separately.
6. **Shift Reports**: overview, reporting-window monitoring, archive with search/filters, report details, incident reports, equipment-failure reports, missed-report alerts. Manpower is derived from verified attendance; shift identifiers are generated from the site schedule; windows that pass their deadline without a report raise a missed-report alert and a flagged event automatically; a demo form submits reports (marked **Demo (dashboard)**, never as a real mobile submission) and a demo button simulates a missed deadline.
7. **Fleet Management**: 12-column list, four statuses, details (info, location, sessions, drivers, inspections, damage history, maintenance), CRUD, status updates, deactivate/reactivate, and rules that block invalid states (double-claiming a vehicle, a driver holding two vehicles, marking a vehicle Available with an unresolved high-priority fault).
8. **Trips & Inspections**: sessions with all fields, pre-trip (4 exterior photos + dashboard photo + odometer + fuel + warning lights + damage + description) and post-trip (final odometer + dashboard photo + damage checklist + issues) forms, history, session detail with trip path map, negative distance rejected, tracking stops when a session is released.
9. **Maintenance**: 6 categories, 4 statuses, alerts created automatically from post-trip issues (or manually), forward-only status flow, resolution required to resolve, vehicle status updated accordingly.
10. **Flagged Events**: mock location, failed liveness, missed reporting window, reported vehicle fault, outside geofence, missing check-out; detail view, append-only notes, review/resolve; nothing is deleted.
11. **Audit Logs**: append-only, 9 fields, filters, previous/new value diff. No delete or edit exists in the UI or the API layer.
12. **Administration**: accounts list/add/edit/activate/deactivate, reset demo credentials, role display; protects the last active admin and your own account.
13. **Settings**: profile and password change, light/dark theme, rows per page, simulation controls, API configuration status with a connection test, demo-data reset, application info.

Cross-cutting: protected routes, session persistence (8 h), cross-tab logout, collapsible sidebar and mobile drawer, toasts, confirmation dialogs, loading/empty/error states, form validation (React Hook Form + Zod), keyboard-accessible dialogs and tables.

## Mock database

* Seeded on first launch by `src/services/mock/seed.ts` (deterministic PRNG, fixed seed value). Dates are generated relative to the moment of first launch so the demo always looks current.
* Contents: 30 workers, 3 sites (North Drilling Site, West Well Development, South Water Exploration), 8 vehicles, 4 accounts, ~250 attendance records, ~30 shift reports, 18 vehicle sessions, 34 inspections, 9 maintenance alerts, ~27 flagged events, ~60 audit entries. An automated test checks the 10 referential-integrity rules.
* Stored in `localStorage` key `sfa.db.v1`. All writes go through `write()` which is transactional: if an operation throws, in-memory changes are rolled back and nothing is persisted.
* Reset: **Settings → Reset demo data** (restores the seed, re-dated to now, including the audit log). Or clear the site's localStorage in the browser.
* Mock repositories (`src/services/repositories/*`) hold all business rules; React components never import them. They are reached only through `src/api/*`.

## Switching to the real backend

Set `VITE_DATA_MODE=api` and `VITE_API_BASE_URL=http://your-server/api`. The same `src/api/*` functions then call Axios. See `API_INTEGRATION_GUIDE.md` for every endpoint, payload and the rules the backend must enforce. The endpoint list is a **proposed contract**; no backend exists yet and api mode has **not** been tested against one.

## Project structure

```
src/
  api/            client.ts (Axios), endpoints.ts, *.api.ts (one per domain; mock/api switch)
  services/
    mock/         db.ts (localStorage DB + transactions + audit), seed.ts
    repositories/ business rules per domain (mock backend)
  types/          models.ts (18 entities), db.ts, api.ts (queries, inputs, rows)
  hooks/          useAuth, useTheme, useData, useMutationToast
  components/     ui/ (kit), maps/ (Google Maps), charts/, domain/ (shared pieces)
  layouts/        AppLayout (sidebar, top bar)
  pages/          one file per screen
  routes/         ProtectedRoute
  utils/          calc (hours, overtime, distance, geofence), time (shifts, formatting), hash, prng, download
  config/         environment-driven configuration
  test/           workflow + UI tests
e2e/              Playwright specs
docs/             SCHEMA_MAPPING.md
```

## Testing results (build environment)

| Check | Result |
|---|---|
| `tsc --noEmit` (strict) | passes |
| `npm run build` | passes |
| `npm test` | **70 / 70 pass**: seed volumes + integrity (20), workflow tests via the API layer (19), React Testing Library UI tests (31: login, protected routes, session reload, logout, every route renders, 10 overview cards, site wizard end to end, worker validation + duplicate, empty state, filter, theme) |
| Playwright specs (`e2e/`) | written, **not executed** (no browser available in the build sandbox) |

Real bugs found by these tests and fixed: new sites/vehicles collided with seeded IDs (counters not advanced); seeded vehicles left "Available" while carrying unresolved critical faults.

## Known limitations

* **Google Maps is unverified against a live key.** The code is written against the official API and typed with `@types/google.maps`, and the missing-key / error states are tested, but the interactive map, circle, marker drag and Places search were not exercised in a browser.
* **No visual QA.** The UI was verified through DOM-level tests, not by looking at it in a browser. Spacing, dark-mode contrast and mobile layout (written with responsive Tailwind classes) deserve a manual pass.
* **Playwright specs have not been run**; treat them as a starting point and expect selector adjustments.
* Mock-mode photos/voice notes record **file names only**; no binary is stored. Inspection photos render as labelled placeholders.
* Trip points and vehicle positions are **simulated**; they are labelled and can be disabled. Nothing is real GPS.
* Demo auth is browser-side and explicitly not secure. Seed content is date-relative to first launch.
* Shift schedules use a fixed UTC+2 site time zone (no DST handling).
* API mode is implemented as a client contract only; it has never talked to a real backend.
* CSV export exists for attendance (records and daily/weekly/monthly summaries); other tables are not exportable.
* Live Operations shows checked-out as counts per site, not as a separate worker list.
* The seed data keeps a `localStorage` footprint of ~300 KB; browsers allow ~5 MB, so heavy demo use is fine but not unbounded.
new updates 
test 