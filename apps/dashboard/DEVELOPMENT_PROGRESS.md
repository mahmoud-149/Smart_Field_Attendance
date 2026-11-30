# DEVELOPMENT PROGRESS

State: **all 11 milestones implemented; automated checks green; items needing a browser or a Google Maps key are unverified (listed below).**

## Commands
```
npm install
npm run typecheck     # passes
npm test              # 70/70 pass
npm run build         # passes
npm run dev           # http://localhost:5173
npm run test:e2e      # Playwright (needs: npx playwright install chromium) - NOT yet run
```

## Milestones
| # | Milestone | Status |
|---|---|---|
| 1 | Inspection, architecture, setup (no prior project existed) | done |
| 2 | Layout, navigation, auth, theme | done; login/session/logout/protected routes verified by UI tests |
| 3 | Mock DB, entities, services, persistence | done; verified (seed integrity, persistence, reset, rollback) |
| 4 | Overview and Live Operations | done; overview cards verified by test, Live Ops render-tested only |
| 5 | Sites and Google Maps geofences | done; wizard verified end to end WITHOUT a Maps key; live map unverified |
| 6 | Workforce and Attendance | done; rules verified |
| 7 | Shift Reports | done; submit, manpower, incident highlighting, missed window verified |
| 8 | Fleet, Trips, Inspections | done; custody rules, negative distance, tracking stop verified |
| 9 | Maintenance and Flagged Events | done; workflow verified |
| 10 | Audit Logs, Administration, Settings | done; append-only, account safeguards verified |
| 11 | Integration prep, testing, docs | done (README, API_INTEGRATION_GUIDE, docs/SCHEMA_MAPPING, .env.example); Playwright not executed |

## Known bugs / gaps (none known in tested paths)
- Google Maps interactive features untested with a live key.
- No visual/responsive/dark-mode QA in a real browser.
- Playwright specs unexecuted; selectors may need adjusting.
- API mode has never run against a real backend.
- Mock-mode attachments store file names only.

## Exact next steps
1. `npm install`, `npm run dev`, click through every page once in Chrome (also dark mode and a phone-width window).
2. Add `VITE_GOOGLE_MAPS_API_KEY` and exercise: site wizard map click, marker drag, radius slider, place search, Live Ops map, trip path.
3. `npx playwright install chromium` then `npm run test:e2e`; fix selectors.
4. When the Node.js backend exists: follow API_INTEGRATION_GUIDE.md, set `VITE_DATA_MODE=api`.

## Files
All files are new in this project. Structure and responsibilities are listed in README.md.
