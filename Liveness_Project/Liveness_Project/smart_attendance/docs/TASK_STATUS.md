# Task status: every task of the Person B plan, honestly

Status words:
* **DONE**: built and tested here (automatic tests). You still need to understand it and run it once on your PC.
* **DRAFT**: written, but needs your review or an agreement with other people.
* **YOU RUN IT**: the tool and the template are ready, but the task needs YOUR webcam, YOUR face or other people. The result tables are **empty on purpose**: nobody can invent them for you.
* **TEAM**: a meeting or a job for several people.

## Shared tasks

| ID | Day | Task | Status | What exists | What you still do |
|---|---|---|---|---|---|
| S1 | 1 | Write the contract with A | DRAFT | `shared/contract.md` (proposal, open decisions marked) | Sit with Person A, change it, fill the sign-off |
| S2 | 2-5 | Collect test data | TEAM | guide in `shared/data/README.md`, header of `shared/metadata.csv`, `.gitignore` keeps photos out of git | Collect photos/videos with A, with consent |
| S3 | 5 | Freeze the contract | TEAM | sign-off table in the contract | Tell the backend owner and the mobile developer the embedding format |
| S4 | daily | 10-minute check-in | TEAM | `docs/daily_notes.md` | Do it, write 3 lines per day |
| S5 | 7 | Joint demo with A | TEAM | `run_checkin.py` runs with A's stubs (and `--simulate`) | Demo together, write the problems |
| S6 | 12 | Swap the stub for A's real code | DONE (switch) | `face_api.py`: one environment variable `FACE_API_MODULE` | A must deliver the real module |
| S7 | 13 | End-to-end test on the webcam | YOU RUN IT | automatic end-to-end tests with a simulated person; `docs/bug_list.md` has 21 scenarios | Run them with the real webcam and A's code, write the bugs |
| S8 | 14 | Final demo and handover | TEAM | `docs/demo_script.md`, deliverables below | Present and hand over |

## Person B tasks

| ID | Day | Task | Status | Files | What you still do |
|---|---|---|---|---|---|
| B1 | 1 | Contract and stubs | DONE (stubs) / DRAFT (contract) | `stubs.py`, `shared/contract.md` | Agree the contract with A |
| B2 | 1 | Python environment | DONE | `requirements.txt`, `download_model.py`; MediaPipe API change documented in `landmarks.py` | Install on your PC (README section 1) |
| B3 | 2 | `geofence.py` | DONE | `geofence.py` | Read and understand it |
| B4 | 2 | Geofence unit tests | DONE | `tests/test_geofence.py` | Run `pytest` |
| B5 | 3 | `config.py` | DONE | `config.py` (all numbers are first guesses) | Tune later (B18) |
| B6 | 3 | `decision.py` + tests | DONE | `decision.py`, `tests/test_decision.py` | Confirm the meaning of `fallback` with the team |
| B7 | 4 | Webcam loop, landmarks, FPS | DONE (code); YOU RUN IT | `liveness_webcam.py`, `camera_loop.py`, `landmarks.py`; tested with a fake camera and with the real MediaPipe model on a photo | Run it on your webcam: check the FPS and that turning LEFT raises the yaw number |
| B8 | 4 | EAR + plot + first threshold | DONE (code); YOU RUN IT | `ear.py`, `record_ear.py` | Record your own blinks: **your** `ear_plot.png` is the deliverable |
| B9 | 4 | Blink detector with debouncing | DONE | `blink.py`, `tests/test_ear_blink.py` | Tune the threshold from your plot |
| B10 | 5 | Head-turn detector | DONE | `head_turn.py`, `tests/test_head_turn.py` | Confirm the direction on your webcam |
| B11 | 5 | Failure notes | YOU RUN IT | `trial_runner.py`, `summarize_trials.py`, `docs/failure_notes.md` (template) | Test with different people, safety glasses, distances, angles |
| B12 | 6 | Challenge manager | DONE | `challenge.py`, `tests/test_challenge.py` | |
| B13 | 6 | One-face continuity + embedding hook | DONE | `continuity.py`, `liveness_session.py` | The identity check needs A's real model |
| B14 | 7 | GPS traces + `check_movement()` | DONE | `make_gps_traces.py`, `data/gps_traces/`, `movement_checks.py` | |
| B15 | 7 | `check_clock()` + isMock input | DONE | `clock_checks.py`; `is_mock` is a field of the GPS fix | The real flag and clock can only be tested on a real phone |
| B16 | 7 | Joint demo with A | TEAM | `run_checkin.py` | Demo with A |
| B17 | 8 | Attack tests | YOU RUN IT | `trial_runner.py --attack ...`, `docs/attack_results.md` (protocol + empty table) | Do the real attacks, record, summarize |
| B18 | 9 | Fix weak spots, tune | YOU (needs B17, B11) | `config.py`, `fail_on_wrong_direction`, tests protect you | Change thresholds from your results, re-run `pytest`, regenerate golden vectors |
| B19 | 9-10 | Volunteer test | YOU RUN IT | `trial_runner.py`, `summarize_trials.py`, `docs/volunteer_results.md` (template) | 10 people, 5-10 attempts each |
| B20 | 10 | Clean code | DONE | small pure functions, docstrings, no numbers hard-coded outside `config.py`, `mutation_check.py` | Review once |
| B21 | 11 | Port spec | DONE | `docs/port_spec.md`, `docs/golden_vectors.json`, `make_golden_vectors.py` | Walk through it with the mobile developer |
| B22 | 11 | Mapping list | DONE | `docs/mapping.md` (facts marked verified / guess) | Review with the mobile developer; decide the phone library |
| B23 | 12 | Real functions + `run_checkin.py` | DONE (script); needs A | `run_checkin.py`, `face_api.py` | Set `FACE_API_MODULE` when A delivers |
| B24 | 12 | Optional: pair-port the geofence | TEAM (not done) | port spec + test vectors make it quick | Do it with the mobile developer if time allows |
| B25 | 13 | End-to-end test with A | YOU RUN IT | `tests/test_run_checkin_e2e.py` (simulated) and `docs/bug_list.md` | Real webcam run, fix B-side bugs |
| B26 | 13-14 | Liveness report | DRAFT | `docs/liveness_report.md` (method, limits and references written; results marked **[FILL]**) | Fill sections 3.2 to 3.4 from your real results |
| B27 | 14 | Defended/undefended table, demo script | DRAFT | `docs/defended_undefended.md`, `docs/demo_script.md` | Fill "Your real result" after B17; rehearse |

## Final deliverables checklist (day 14)

- [x] Liveness, geofence, movement and clock modules with tests
- [ ] Config file with **tuned** thresholds (after B18)
- [ ] Attack table and volunteer pass-rate table (after B17, B19)
- [x] Port spec + mapping list
- [ ] Liveness, GPS and clock rows for the defended/undefended table: rows drafted, fill your real results
- [ ] Shared: `contract.md` signed, dataset, `run_checkin.py` end-to-end demo with A's real code
