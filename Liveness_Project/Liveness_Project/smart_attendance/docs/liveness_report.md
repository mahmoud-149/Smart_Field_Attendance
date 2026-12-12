# Liveness and On-Phone Checks: report section (task B26)

**STATUS: DRAFT.** Sections 2, 4, 5, 6 describe what was built and its limits. Everything marked **[FILL]** must come from YOUR real tests (B8, B11, B17, B18, B19). Do not invent numbers: if a test was not done, say so.

---

## 1. Purpose and scope

Person B's part of the Smart Field Attendance System decides whether a check-in is **allowed**. A check-in is accepted only if all of these hold at the same time:

1. the phone is **inside the geofence** of one of the worker's active sites, with a GPS reading that is accurate enough;
2. the location is **not mocked** (the operating system's mock-location flag is off) and the GPS history looks like real movement;
3. the person in front of the camera is **alive** (not a photo or a recorded video): liveness;
4. the face **matches** the enrolled worker (Person A's face recognition).

This section covers 1 to 3 and the decision that combines all four. It was built as a **Python prototype** (webcam and fake GPS data); the phone app is built separately from `docs/port_spec.md`. Out of scope: face recognition itself (Person A), the server, the dashboard.

## 2. Method

### 2.1 Pipeline

```
GPS trace --> geofence (inside / outside / weak GPS) --+
              movement checks (jump, speed, frozen, perfect accuracy)
              clock check (device vs server / monotonic clock)
              mock flag (from the OS) -----------------+--> pre-screen: stop here if already blocked
                                                             |
                                       liveness challenges (2 random: blink / turn left / turn right)
                                       one-face continuity (+ same person at start and end)
                                                             |
                                       face match (Person A) --> decision: allow / block / retry / fallback --> record
```

A worker who is outside the site, or whose phone reports a mock location, is stopped **before** the challenges, so nobody is asked to blink for nothing.

### 2.2 Why active liveness with random challenges

A printed photo cannot respond to an instruction, and a video recorded earlier cannot know what will be asked. The system asks **two different challenges chosen at random from three** (blink, turn left, turn right): six possible ordered sequences, drawn with a secure random generator so an attacker cannot predict them. Because there is only one blink challenge, **every sequence contains at least one head turn**. This matters: a photo with the eyes cut out and a real person blinking behind it could pass a blink-only check, but it cannot turn its head. Each challenge has its own time limit.

### 2.3 Blink detection

The **eye aspect ratio** (EAR) [1] is computed from six landmarks around each eye:

EAR = ( |p2 - p6| + |p3 - p5| ) / ( 2 |p1 - p4| )

An open eye gives about 0.3, a closed eye about 0. Because it is a ratio it does not depend on the distance to the camera. The two eyes are averaged. A blink is: EAR below a threshold for a few frames, then back above it. Noise is rejected by four mechanisms: a **minimum** number of closed frames (a one-frame dip is noise), a **maximum** (eyes held shut are not a blink), **hysteresis** (once closed, the eye must rise above threshold + margin to count as open, so values hovering near the threshold do not flicker) and a short **refractory period** after each blink. A lost face cancels any closure in progress, so "face lost, then found" can never count as a blink.

### 2.4 Head-turn detection

The nose tip is located **between the two cheek edges**: yaw ratio = (nose - right cheek) / (left cheek - right cheek), about 0.5 when looking straight. The ratio rises when the person turns to their own left and falls for their right. A turn counts only if (1) the person **first looked straight** for a few frames, (2) the ratio then stayed beyond a threshold for a few frames, and (3) the direction is the one requested. This is a 2D approximation of the real head angle: good enough to ask "did the head turn clearly?", not to measure degrees.

### 2.5 One-face continuity and the identity hook

During the challenges the camera must keep seeing **the same single person**. The check fails if a second face stays in view, if the face is lost for too long, or if the face box jumps or changes size between two frames (a different person stepping in). For the case where someone swaps in at the same position and size, a **hook** compares the person at the start with the person at the end using Person A's embedding functions. Until A's real model is connected the hook reports "not checked": the prototype never pretends it checked.

### 2.6 Geofence

A site is a circle (centre, radius). The distance is computed with the **haversine** formula, which accounts for the Earth's curvature. A check-in is inside only if the site is active, the GPS **accuracy** value is better than a limit, and the distance is within the radius. "Weak GPS" is kept separate from "outside", because the decision treats them differently (weak GPS may be retried, outside is blocked). A worker may have several sites; the nearest matching one is used.

### 2.7 GPS movement checks

Four patterns that real phones do not produce but fake-GPS tools do: a **location jump** (a long hop at impossible speed), **impossible speed**, a **frozen location** (identical coordinates for many seconds; real GPS always jitters) and **perfect accuracy** (the phone claims better accuracy than any phone has, all the time). Movement smaller than the two error circles added together is ignored, because it may be pure noise. A long trip taken slowly (for example 60 km in two hours) is not suspicious.

### 2.8 Clock check

Attendance records carry a time, so changing the phone's clock is a cheat. **Online**, the device clock is compared with the server clock. **Offline** (the usual case at a remote site) the phone uses its **monotonic clock**, a stopwatch the user cannot set: at every server sync it saves an anchor (server time, device time, monotonic time), and later estimates the server time as anchor + elapsed monotonic time. A big difference is flagged. After a reboot the monotonic clock restarts, so the result is "unverified" (not an alarm): the server must re-check the record when it syncs.

### 2.9 Decision logic

| Situation | Action | Flag for the administrator |
|---|---|---|
| mock location | block | `mock_location` |
| outside the site | block | none |
| jump / impossible speed / frozen / perfect accuracy, or clock difference | fallback (manual review) | the pattern name, `clock_skew` |
| weak GPS, liveness failed, or face mismatch, attempts left | retry | `liveness_failed` on every failed liveness attempt |
| same, retry limit reached | fallback | `liveness_failed`, `weak_gps`, `face_mismatch` |
| everything passed | allow | none |

`fallback` (the plan does not define it) is used here as: save the record as **unverified** and let a supervisor decide. This definition must be confirmed by the team.

### 2.10 Implementation and testing approach

Python, OpenCV, NumPy, MediaPipe **Tasks API** `FaceLandmarker` (the older `mp.solutions` API no longer exists in the current release) and pytest. All thresholds are in one file (`config.py`). The logic functions are small and pure (no camera, no clock inside), so they can be tested without a camera and rewritten for the phone. A **simulated user** (scripted face landmarks) drives automatic tests of the whole liveness session; these simulations only prove that the code reacts as designed and are **not** evidence about real attacks.

## 3. Results

### 3.1 Automated tests (measured)

* **335 automated tests pass**, including 8 that run the real MediaPipe model on a real face photo (they confirm that the landmark numbers sit where the code assumes, that EAR and yaw values are plausible, and that a still photo fed as video never passed the liveness check in 3 of 3 random draws; this last one is a **digital sanity check, not the physical printed-photo attack** of task B17).
* A **mutation check** introduced 22 deliberate bugs into the logic code (for example "mock location no longer blocks", "left and right swapped", "geofence edge excluded"). Every one was detected by at least one test. (One of them first exposed a weak test, which was then fixed.)
* The geofence, movement, clock and decision logic is tested against the 8 fake GPS trace files and an exhaustive grid of decision inputs (545 stored input/expected-output pairs in `docs/golden_vectors.json`, which the mobile developer uses to check the port).

### 3.2 Threshold tuning **[FILL]**

| Threshold | First guess | Final | Why it changed (which test showed it) |
|---|---|---|---|
| `ear_threshold` | 0.21 | | from my EAR plot (B8) |
| `ear_reopen_margin` | 0.02 | | |
| `blink_min_closed_frames` | 2 | | |
| `blink_max_closed_frames` | 30 | | |
| `yaw_turn_delta` | 0.15 | | |
| `yaw_neutral_band` | 0.08 | | |
| `yaw_hold_frames` | 3 | | |
| `challenge_timeout_s` | 6.0 | | |
| `challenge_count` | 2 | | |
| `fail_on_wrong_direction` | False | | |
| `max_attempts` | 3 | | |
| others | | | |

### 3.3 Volunteer pass rates **[FILL from `docs/volunteer_results.md`]**

Number of volunteers: __ . Attempts per volunteer: __ . Conditions: normal, safety glasses, dim light.

| Condition | Attempts | Pass rate | 95% CI | BPCER |
|---|---|---|---|---|
| normal | | | | |
| safety glasses | | | | |
| dim light | | | | |
| all | | | | |

Comment: how often do real people fail, and why?

### 3.4 Attack results **[FILL from `docs/attack_results.md`]**

| Attack | Attempts | APCER | 95% CI | After the fix |
|---|---|---|---|---|
| printed photo | | | | |
| photo on a phone screen | | | | |
| recorded video | | | | |
| person swap during the challenge | | | | |

Terms follow ISO/IEC 30107-3 [2]: APCER = share of attacks accepted as real; BPCER = share of real attempts rejected.

## 4. Limits (what this does NOT protect against)

* **Real-time deepfakes and video injected as a virtual camera, and 3D masks.** Active challenge-response does not stop an attacker who can synthesize the requested movement live. **[CHECK]** how the main project document scopes the anti-spoofing requirement and keep this paragraph consistent with it.
* **GPS spoofing at signal level** (a transmitter faking satellite signals): the phone's operating system receives consistent fake data, so software checks cannot see it. The movement checks only catch crude patterns. The mock flag only catches spoofing apps, and a rooted or hooked phone can hide it.
* **The mock flag is Android-only** in the Flutter plugin considered (`Position.isMocked` is always `false` on iOS).
* **The mock flag and the clock anchor were not tested on a real phone** (they cannot be tested on a PC); the logic around them is unit-tested.
* **A webcam is not a phone camera.** Frame rate, optics and lighting differ; all frame-based thresholds must be re-tuned on the phone (`docs/mapping.md`).
* **Small samples.** Pass rates come from a small number of volunteers, so the confidence intervals are wide.
* **2D approximations.** Head turn comes from a 2D landmark ratio, and EAR reads wrongly when the head is turned a lot (seen on a test photo), so EAR is only used while the person looks forward.
* **The same-person check (start vs end) depends on Person A's real model.** With the stubs it says "not checked".
* **`fallback` is a design assumption** that needs the team's agreement.
* **Accessibility:** a worker who cannot blink or turn their head would fail every attempt and end in `fallback`; a manual route must exist.
* **Privacy:** the prototype stores no camera pictures; trial files contain only participant codes and results.

## 5. Defended / undefended

See `docs/defended_undefended.md`. Each row says whether the evidence is **tested**, **by design only** or **not testable here**.

## 6. Future work

Passive liveness (texture or depth cues) to complement the challenges; real 3D head pose from a face-pose matrix instead of the 2D ratio; a per-person EAR calibration; challenge-timing analysis (how soon after the prompt did the movement start); device-integrity attestation (for example Google Play Integrity on Android); server-side plausibility checks on timestamps and trajectories.

## 7. References

[1] T. Soukupova and J. Cech, "Real-Time Eye Blink Detection using Facial Landmarks," 21st Computer Vision Winter Workshop, 2016.
[2] ISO/IEC 30107-3:2023, Information technology, Biometric presentation attack detection, Part 3: Testing and reporting.
[3] Google AI Edge, "Face landmark detection guide for Python" (MediaPipe), https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker/python (accessed December 2026).
[4] Android Developers, "Location" (`isMock()`), https://developer.android.com/reference/android/location/Location (accessed December 2026).
[5] Google ML Kit, "Face detection," https://developers.google.com/ml-kit/vision/face-detection (accessed December 2026).
[6] Baseflow, `geolocator` package, `Position.isMocked`, https://pub.dev/documentation/geolocator/latest/geolocator/Position/isMocked.html (accessed December 2026).
