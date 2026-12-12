# Person B: liveness and on-phone checks (Python prototype)

Smart Field Attendance & Workforce Verification System, Graduation Project 2026-2027.

This project decides **whether a check-in is allowed**. It looks at the GPS position, the GPS history, the phone clock, the "mock location" flag and, with the webcam, whether a **live person** is in front of the camera. It is a **Python prototype** (webcam + fake GPS files). The phone app is built separately from `docs/port_spec.md`.

## READ THIS FIRST: what is done and what is not

| | |
|---|---|
| **Done and tested** | all the logic: geofence, decision, blink, head turn, challenges, continuity, GPS movement checks, clock check, record, the tools, the documents |
| **Draft: needs your review or your team** | `shared/contract.md` (agree it with Person A), the meaning of `fallback`, the report (`docs/liveness_report.md`) |
| **You must run it with your webcam / people** | EAR plot (B8), failure notes (B11), attack tests (B17), volunteer tests (B19), the real end-to-end test (S7) |
| **Team work** | data collection (S2), contract freeze (S3), daily check-ins, joint demos, hand-over |

* The tables for attacks, volunteers and tuning are **empty on purpose**. Real numbers can only come from real tests. If a test is not done, say so in the report.
* **Every threshold in `config.py` is a first guess.** Tune it from your own data (B8, B11, B18, B19).
* Tests with the *simulated person* only prove that the code behaves as designed. They are **not** attack-test results.
* The full list of tasks with their status: `docs/TASK_STATUS.md`.
* Tested here with Python 3.12, MediaPipe 0.10.33, NumPy 2.5.4, OpenCV 5.0 (headless build), matplotlib 3.11, pytest 9.2. Not tested here: a real webcam, a real phone, Windows or macOS.

## 1. Set up (once)

Open a terminal in this folder.

```
python -m venv venv
venv\Scripts\activate            # Windows
source venv/bin/activate         # Mac / Linux
pip install -r requirements.txt
python ai/liveness/download_model.py
```
(If `pip install mediapipe` fails, use Python 3.12 or 3.11. If `python` is not found, try `python3` or `py`.)

**MediaPipe note (task B2):** the old `mp.solutions.face_mesh` API **no longer exists** in current MediaPipe. This project uses the new **Tasks API** (`FaceLandmarker`), which needs the model file that `download_model.py` downloads (about 3.7 MB, from Google).

## 2. Check that everything works

```
python -m pytest
```
All tests must pass. A few are **skipped** unless you have the model file and a photo of a face (`shared/data/sample_face.jpg`, an ordinary un-mirrored photo of yourself with open eyes): they run the real MediaPipe model. Add the photo and run again to include them.

## 3. Try it without a camera (a simulated person)

```
python ai/liveness/run_checkin.py --gps-trace ai/liveness/data/gps_traces/normal_walk.csv --simulate good
```
Expected: `Decision : ALLOW  (verified attendance: True)` and a line saved in `checkin_records.jsonl`.

More situations (all simulated):

| Command (add after `run_checkin.py --gps-trace ai/liveness/data/gps_traces/`) | Expected |
|---|---|
| `outside_site.csv --simulate good` | BLOCK, reason `outside_geofence`, no challenges asked |
| `mock_flag.csv --simulate good` | BLOCK, flag `mock_location` |
| `jump_50km.csv --simulate good` | FALLBACK, flag `location_jump` |
| `normal_walk.csv --simulate static_photo` | 3 attempts, FALLBACK, flag `liveness_failed` |
| `normal_walk.csv --simulate good --stub-match false` | 3 attempts, FALLBACK, flag `face_mismatch` |
| `normal_walk.csv --simulate good --device-clock-offset-s 3600` | FALLBACK, flag `clock_skew` |

Other `--simulate` values: `wrong_direction`, `two_faces`, `swap`, `face_lost`.

## 4. Use your webcam (these are YOUR tasks)

| Task | Command | Result |
|---|---|---|
| B7: see the landmarks and the FPS | `python ai/liveness/liveness_webcam.py` | live EAR, yaw, FPS; verdict at the end. Check: turn to YOUR LEFT, the yaw number goes UP |
| B8: record blinks, choose the first threshold | `python ai/liveness/record_ear.py --seconds 20` | `ear_recording/ear_plot.png` and a suggested `ear_threshold` for `config.py` |
| B11 / B17 / B19: repeated attempts, logged | `python ai/liveness/trial_runner.py --participant P01 --condition normal --attempts 5` | rows in `trials/trials.csv` |
| Tables for the report | `python ai/liveness/summarize_trials.py trials/trials.csv` | pass rates, attack table (APCER / BPCER) with confidence intervals |
| A real check-in | `python ai/liveness/run_checkin.py --gps-trace ai/liveness/data/gps_traces/normal_walk.csv` | the whole flow with the webcam |

Protocols and empty result tables: `docs/failure_notes.md`, `docs/attack_results.md`, `docs/volunteer_results.md`.
Keys in the camera window: `q` or ESC to quit. The picture is shown mirrored like a selfie; the detection uses the real picture.

## 5. Folder map

```
README.md                      this file
requirements.txt  pytest.ini  .gitignore (keeps photos and trial files out of git)
shared/
  contract.md                  S1/B1  the contract with Person A (DRAFT)
  metadata.csv  data/README.md S2     data collection guide (consent first!)
ai/liveness/
  config.py                    B5   every threshold, in one place
  stubs.py                     B1   FAKE versions of Person A's functions
  face_api.py                  S6   the one place where A's real functions plug in (FACE_API_MODULE)
  geofence.py                  B3   haversine, inside_site, inside_any_site, evaluate_location
  decision.py                  B6   the judge: allow / block / retry / fallback + flags
  landmarks.py                 B2   MediaPipe wrapper (Tasks API) + FaceObservation
  download_model.py            B2   downloads the MediaPipe model file
  ear.py                       B8   eye aspect ratio + threshold suggestion
  blink.py                     B9   blink detector with debouncing
  head_turn.py                 B10  yaw ratio + head-turn detector
  challenge.py                 B12  random challenge manager
  continuity.py                B13  one-face continuity + identity hook
  liveness_session.py          B12+B13 glue: continuity + challenges
  movement_checks.py           B14  GPS jump / speed / frozen / perfect accuracy
  make_gps_traces.py           B14  creates the fake GPS files in data/gps_traces/
  clock_checks.py              B15  device clock vs server / monotonic clock
  records.py                   B23  saves a check-in record (JSON lines)
  run_checkin.py               B23  a full check-in: GPS -> liveness -> face match -> decision -> record
  camera_loop.py                    camera helpers, drawing, simulated runs
  liveness_webcam.py           B7   webcam preview with landmarks, EAR, yaw, FPS
  record_ear.py                B8   records EAR, saves the plot, suggests a threshold
  trial_runner.py              B11/B17/B19  repeated attempts logged to CSV
  summarize_trials.py          B19/B17/B26  pass rates and attack tables
  synthetic.py                      simulated face and simulated person (tests and --simulate only)
  make_golden_vectors.py       B21  writes docs/golden_vectors.json for the port
  mutation_check.py            B20  "do my tests notice mistakes?" (optional)
  data/demo_sites.json              two demo sites
  data/gps_traces/                  8 fake GPS files + README
  tests/                            automatic tests
docs/
  port_spec.md                 B21  every function with pseudocode (for the mobile developer)
  golden_vectors.json          B21  inputs with expected outputs, to test the port
  mapping.md                   B22  what changes on a phone, every threshold to re-tune
  attack_results.md            B17  protocol + empty table
  failure_notes.md             B11  protocol + empty table
  volunteer_results.md         B19  protocol + empty table
  liveness_report.md           B26  report section (draft, results to fill)
  defended_undefended.md       B27  table
  demo_script.md               B27  demo script and likely questions
  bug_list.md                  S7   end-to-end scenarios + bug table
  daily_notes.md               S4   daily check-in notes
  TASK_STATUS.md                    status of every task
```

## 6. Concepts in plain words

| Word | Meaning |
|---|---|
| **Geofence** | an imaginary circle (centre + radius in metres) around a work site |
| **Haversine** | the formula for the distance between two GPS points on the round Earth |
| **GPS accuracy** | "the real position is within this many metres". Bigger = worse |
| **Mock location** | a fake GPS position produced by an app; Android sets a flag on it |
| **Liveness** | proof that a live person (not a photo or video) is in front of the camera |
| **Challenge-response** | the system asks for a random action (blink, turn left, turn right); a photo cannot respond |
| **Landmarks** | numbered points MediaPipe finds on a face (eye corners, nose tip, cheek edges) |
| **EAR** | eye aspect ratio: eye height divided by eye width. About 0.3 open, about 0 closed |
| **Yaw ratio** | where the nose is between the two cheeks. 0.5 = straight. Up when you turn to YOUR left |
| **Threshold** | the number that turns a measurement into a yes/no |
| **Debouncing / hysteresis** | ignoring tiny jumps so noise does not count as a blink |
| **Continuity** | the camera keeps seeing the same single face (no swap, no second person) |
| **Embedding** | a list of numbers that represents a face (Person A's part) |
| **Stub** | a fake function with the right name and answer shape, used until the real one exists |
| **Retry / fallback** | try again / save as unverified and let a supervisor decide |
| **APCER / BPCER** | the share of attacks accepted / the share of real people rejected (ISO/IEC 30107-3) |
| **Simulated vs real test** | simulation checks the code; only real people and real cameras show how the system behaves |
| **Golden vectors** | ready-made inputs and expected outputs to prove that the Dart/Kotlin port equals the Python code |
| **Port** | rewriting the logic in the phone's language (Dart or Kotlin) |

## 7. Troubleshooting

* *"Cannot open camera"*: close Zoom/Teams/browser tabs that use the camera, or try `--camera 1`.
* *"Model file not found"*: run `python ai/liveness/download_model.py`. If you have no internet there, download the file from the link inside `landmarks.py` and put it at `ai/liveness/models/face_landmarker.task`.
* *Yaw goes the wrong way when you turn*: your camera frames are mirrored. Set `mirror_input = True` in `config.py`.
* *Blinks are missed*: check the FPS (`liveness_webcam.py`), improve the light, and re-do `record_ear.py`.
* *A test fails after you changed `config.py`*: that is the safety net working. Read the message; if the change is intended, update the test or regenerate the vectors (`python ai/liveness/make_golden_vectors.py`).
* Windows PowerShell may block `venv\Scripts\activate`: use `cmd`, or run `Set-ExecutionPolicy -Scope Process RemoteSigned`.
