# Port spec (task B21): Python prototype -> Dart / Kotlin

For the **mobile developer**. One short section per function: what goes in, what comes out, which thresholds it uses, and pseudocode. The Python files in `ai/liveness/` are the reference. If this page and the code disagree, **the code wins** (and please tell Person B).

**How to prove your port is right:** `docs/golden_vectors.json` has hundreds of input/expected-output pairs (545 when this page was written) produced by the Python code. Sections: geofence (`haversine`, `inside_site`, `evaluate_location`), `eye_aspect_ratio`, `blink_detector`, `yaw_ratio`, `head_turn_detector`, `check_movement`, `check_clock`, `decide`, `challenge_manager`, `continuity_tracker`, plus the 8 GPS trace files in `ai/liveness/data/gps_traces/`. Feed the same inputs to your port. If all outputs match, your port behaves like the prototype. The file also stores the thresholds it was made with (`config` block).

Threshold **names** are written in `like_this`. Their values live in `ai/liveness/config.py` and are copied into the `config` block of `golden_vectors.json`. They are first guesses and will change after tuning (tasks B18, B19), so **do not hard-code the numbers**: keep one config object. Which ones must be re-tuned on a phone: `docs/mapping.md`.

---

## 0. Conventions and vocabulary (spell these exactly, the backend uses them too)

* Distances in **metres**, speeds in **m/s**, time in **seconds**, latitude/longitude in **degrees**.
* "Frame" = one camera frame that was analysed.
* Inside a liveness session use a **monotonic clock** (never the wall clock: the user can change it).
* A missing measurement is `null`, never `0` and never `NaN` in a stored value.

| Kind | Allowed values |
|---|---|
| `gps_status` | `inside`, `outside`, `weak_gps` |
| decision `action` | `allow`, `block`, `retry`, `fallback` |
| decision `reasons` | `mock_location`, `outside_geofence`, `weak_gps`, `suspicious_movement`, `clock_tampering`, `liveness_failed`, `face_mismatch`, `retry_limit_reached` |
| `flags` (for the dashboard) | `mock_location`, `liveness_failed`, `weak_gps`, `face_mismatch`, `location_jump`, `impossible_speed`, `frozen_location`, `perfect_accuracy`, `clock_skew` |
| challenges | `blink`, `turn_left`, `turn_right` |
| liveness `failure_reason` | `timeout:<challenge>`, `wrong_direction:<challenge>`, `multiple_faces`, `face_lost`, `face_jump`, `face_size_jump`, `identity_changed`, `identity_unverifiable`, `no_usable_frame`, `user_quit`, `session_timeout`, `camera_read_failed` |
| clock `source` | `server`, `anchor`, `reboot`, `none` |

---

## 1. `haversine(lat1, lon1, lat2, lon2) -> metres`   (geofence.py)

Distance between two GPS points on the curved Earth.

```
R = 6371008.8
reject (error) if a value is null/NaN, lat outside [-90, 90] or lon outside [-180, 180]
phi1 = radians(lat1);  phi2 = radians(lat2)
dphi = phi2 - phi1;    dlambda = radians(lon2 - lon1)
a = sin(dphi/2)^2 + cos(phi1) * cos(phi2) * sin(dlambda/2)^2
return 2 * R * asin( min(1, sqrt(a)) )
```
Dart has no `radians()`: use `x * pi / 180`. Expected: `haversine(0,0,1,0)` is about 111195 m.

## 2. Geofence: `gps_accuracy_ok`, `inside_site`, `inside_any_site`, `evaluate_location`   (geofence.py)

Inputs: `lat, lon, accuracy_m` of the phone; `Site{site_id, name, lat, lon, radius_m, active}`; list of the worker's sites. Threshold: `max_gps_accuracy_m`.

```
gps_accuracy_ok(acc, max):   acc != null and not NaN and 0 <= acc <= max

inside_site(lat, lon, acc, site, max):
    site.active and gps_accuracy_ok(acc, max) and haversine(lat, lon, site.lat, site.lon) <= site.radius_m
    # exactly ON the circle counts as inside

inside_any_site(lat, lon, acc, sites, max):
    among the sites where inside_site(...) is true, return the one with the SMALLEST distance (else null)

evaluate_location(lat, lon, acc, sites, max) -> {status, site, distance_m, reason}:
    if lat or lon is null                -> weak_gps  ("no GPS fix")
    if coordinates out of range          -> weak_gps  (never crash on bad GPS data)
    if not gps_accuracy_ok(acc, max)     -> weak_gps
    active = sites where active
    if active is empty                   -> outside   ("no active site")
    m = inside_any_site(lat, lon, acc, active, max)
    if m != null                         -> inside, site = m, distance = haversine to m's centre
    else                                 -> outside, distance = distance to the NEAREST active site
```
Why `weak_gps` is separate from `outside`: the decision treats them differently (`outside` = block, `weak_gps` = retry).

## 3. `check_movement(fixes) -> {flags, max_speed_mps}`   (movement_checks.py)

Input: the recent GPS readings, each `{t_s, lat, lon, accuracy_m, is_mock}` (on the phone: the location updates of the last N seconds, **[AGREE]** with Person B how long a window, 60 s is what the prototype used). Output flags in this order: `location_jump`, `impossible_speed`, `frozen_location`, `perfect_accuracy`.
Thresholds: `max_speed_mps`, `jump_distance_m`, `frozen_min_samples`, `frozen_min_duration_s`, `frozen_max_spread_m`, `perfect_accuracy_m`, `perfect_accuracy_min_samples`.

```
sort fixes by t_s
for each consecutive pair (a, b):
    dt     = max(b.t_s - a.t_s, 0.001)
    dist   = haversine(a, b)
    excess = dist - (a.accuracy_m + b.accuracy_m)     # movement inside the two error circles may be pure noise
    if excess <= 0: continue
    speed = excess / dt
    if speed > max_speed_mps:
        if dist >= jump_distance_m: jump = true  else: impossible = true
flags += location_jump if jump;  impossible_speed if impossible

# frozen: a run of consecutive fixes that all stay within frozen_max_spread_m of the run's FIRST fix
i = 0
while i < n:
    j = i
    while j+1 < n and haversine(fix[i], fix[j+1]) <= frozen_max_spread_m: j += 1
    if (j-i+1) >= frozen_min_samples and (t[j]-t[i]) >= frozen_min_duration_s: frozen = true
    i = j + 1
flags += frozen_location if frozen

if n >= perfect_accuracy_min_samples and every accuracy_m <= perfect_accuracy_m:
    flags += perfect_accuracy
```
Note: a long trip taken slowly (60 km in 2 hours) is **not** flagged: the speed is plausible.

## 4. `has_mock_flag(fixes) -> bool`   (movement_checks.py)

`true` if **any** fix has `is_mock = true`. The flag comes from the operating system. It is only an input here. Platform details: `docs/mapping.md` section 6. Not testable on a PC.

## 5. `check_clock(device_wall_s, monotonic_s, server_time_s?, anchor?) -> {flags, skew_s, verified, source}`   (clock_checks.py)

Threshold: `clock_max_skew_s`. `anchor` = `{server_time_s, device_wall_s, monotonic_s}` saved at the last successful sync (**persist it**, it must survive app restarts).

```
if server_time_s != null:                    # online
    skew = device_wall_s - server_time_s ;  source = "server"
else if anchor != null:                      # offline
    elapsed = monotonic_s - anchor.monotonic_s
    if elapsed < 0: return {flags: [], skew: null, verified: false, source: "reboot"}   # phone rebooted, stopwatch restarted
    skew = device_wall_s - (anchor.server_time_s + elapsed) ;  source = "anchor"
else:
    return {flags: [], skew: null, verified: false, source: "none"}
flags = ["clock_skew"] if abs(skew) > clock_max_skew_s else []
return {flags, skew, verified: true, source}
```
`verified = false` is NOT an alarm: it means "nothing to compare with"; the server must re-check the record when it syncs.

## 6. `eye_aspect_ratio(p1..p6) -> number`   (ear.py)

Six points around one eye (pixel coordinates): `p1`, `p4` = corners, `p2`, `p3` = upper lid, `p5`, `p6` = lower lid.
```
horizontal = distance(p1, p4)          # error if ~0
vertical   = distance(p2, p6) + distance(p3, p5)
EAR        = vertical / (2 * horizontal)
```
Open eye about 0.25 to 0.35, closed close to 0. The face value is the average of both eyes. MediaPipe landmark numbers used: right eye `33,160,158,133,153,144`, left eye `362,385,387,263,373,380`. On a phone using another library, EAR may not exist: see `docs/mapping.md`.

## 7. `BlinkDetector.update(ear) -> bool`   (blink.py)

Call once per frame. Returns `true` on the frame where a blink completes. Thresholds: `ear_threshold`, `ear_reopen_margin`, `blink_min_closed_frames`, `blink_max_closed_frames`, `blink_refractory_frames`.
State: `is_closed`, `closed_frames`, `cooldown` (all start at false/0/0).

```
in_cooldown = cooldown > 0
if in_cooldown: cooldown -= 1
if ear is null:                              # face lost: forget the closure in progress
    is_closed = false; closed_frames = 0; return false
if not is_closed:
    if ear < ear_threshold and not in_cooldown: is_closed = true; closed_frames = 1
    return false
# eye is closed
if ear < ear_threshold + ear_reopen_margin:  # hysteresis: still counts as closed
    closed_frames += 1; return false
# eye re-opened
frames = closed_frames; is_closed = false; closed_frames = 0
if blink_min_closed_frames <= frames <= blink_max_closed_frames:
    cooldown = blink_refractory_frames; return true
return false
```
Debouncing ideas in one place: minimum length (noise), maximum length (eyes held shut), hysteresis (flicker near the threshold), refractory period (double counting), null resets (lost face is never a blink).

## 8. `yaw_ratio(...)` and `HeadTurnDetector.update(ratio)`   (head_turn.py)

`yaw_ratio` = where the nose is between the two cheeks, from 0 to 1 (about 0.5 = looking straight). Using the x coordinates of: nose tip (MediaPipe 1), the **person's right** cheek edge (234), the **person's left** cheek edge (454).
```
width = x_left_cheek - x_right_cheek
if abs(width) < 1e-6: return null            # face edge-on
ratio = (x_nose - x_right_cheek) / width
return (mirror_input) ? 1 - ratio : ratio
```
**Direction:** ratio goes **UP** when the person turns to **THEIR OWN LEFT**, DOWN for their right. If your camera frames are already mirrored, set the option `mirror_input` to true (it returns `1 - ratio`).

`HeadTurnDetector.update(ratio) -> "left" | "right" | null`. Thresholds: `yaw_center`, `yaw_turn_delta`, `yaw_neutral_band`, `yaw_hold_frames`, `neutral_hold_frames`. State: `armed=false`, `neutral_run`, `left_run`, `right_run`.
```
if ratio is null: neutral_run = left_run = right_run = 0; return null
dev = ratio - yaw_center
if abs(dev) <= yaw_neutral_band:
    neutral_run += 1; left_run = right_run = 0
    if neutral_run >= neutral_hold_frames: armed = true
    return null
neutral_run = 0
if not armed: return null                    # must look straight first
if dev >= yaw_turn_delta:   left_run += 1;  right_run = 0
    if left_run  >= yaw_hold_frames: armed = false; left_run = 0;  return "left"
elif dev <= -yaw_turn_delta: right_run += 1; left_run = 0
    if right_run >= yaw_hold_frames: armed = false; right_run = 0; return "right"
else: left_run = right_run = 0               # partial turn
return null
```

## 9. `ChallengeManager`   (challenge.py)

Asks `challenge_count` DIFFERENT challenges, chosen at random from `blink`, `turn_left`, `turn_right`. Each has its own time limit `challenge_timeout_s`. It never reads the camera or the clock: you give it time and measurements.
Use a **secure** random source (`Random.secure()` in Dart, `SecureRandom` in Kotlin): an attacker must not be able to guess the sequence.

`start(t, challenges?)`: pick the challenges (or take the given list), begin the first one: `deadline = t + challenge_timeout_s`, fresh `BlinkDetector` (for blink) or `HeadTurnDetector` (for turns).

`update(t, m?, frame?)` where `m = {ear, yaw_ratio, face_width_ratio}` is null when there is no usable single face:
```
if finished: return status
if t > deadline: finish(fail, "timeout:" + current); return          # frames after the deadline do not count
if m != null and frame != null:
    score = frame_score(m); if score > best_score: best_score = score; best_frame = copy(frame)
if current == blink:      success = blink_detector.update(m?.ear)
else:
    turn = turn_detector.update(m?.yaw_ratio)
    expected = (current == turn_left) ? "left" : "right"
    if turn == expected: success = true
    else if turn != null and fail_on_wrong_direction: finish(fail, "wrong_direction:" + current); return
if success:
    index += 1
    if index == number of challenges:
        if best_frame == null: finish(fail, "no_usable_frame") else finish(pass)
    else: begin next challenge at time t
```
`frame_score(m)` (how good is this frame for face recognition; -1 = unusable):
```
if m.ear < ear_threshold + ear_reopen_margin: return -1            # eyes not clearly open
deviation = abs(m.yaw_ratio - yaw_center)
if deviation > yaw_neutral_band: return -1                         # not looking straight
return 0.5 * (1 - deviation / yaw_neutral_band) + min(m.face_width_ratio, 0.6)
```
Result object: `{passed, challenges_used, best_frame, failure_reason, duration_s, events}`.
`fail_on_wrong_direction` (default false): turning the wrong way is ignored; true = fails at once (stricter, a tuning option for task B18).

## 10. `ContinuityTracker`   (continuity.py)

Each frame you give it all faces found. Thresholds: `max_face_lost_frames`, `multi_face_tolerance_frames`, `max_center_jump_ratio`, `max_size_change_ratio`, `identity_min_similarity`. A face = its box `(center_x, center_y, width)`. State: `failed`, `lost`, `multi`, `last = (cx, cy, width)`.
```
if failed: return fail(failed)
n = count of faces
if n == 0:  lost += 1; multi = 0
            if lost > max_face_lost_frames: fail("face_lost")        else ok (no face this frame)
if n >= 2:  lost = 0; multi += 1
            if multi >= multi_face_tolerance_frames: fail("multiple_faces")   else ok (ambiguous frame, no face given)
# exactly one face
multi = 0
if last != null:
    gap = lost + 1                                       # frames since the face was last seen
    displacement = hypot(cx - last.cx, cy - last.cy) / last.width
    size_change  = abs(width - last.width) / last.width
    if displacement > max_center_jump_ratio * gap: fail("face_jump")
    if size_change  > max_size_change_ratio  * gap: fail("face_size_jump")
last = (cx, cy, width); lost = 0; ok, face = the face
```
Failure is **sticky** until `reset()`.

**Identity hook (Person A's code):** `capture_reference(frame)` stores the embedding of the person at the start (first frame with one face). `check_identity(frame)` computes the embedding at the end and `score = verify(reference, current).score`; same person if `score >= identity_min_similarity`. If A's functions are not connected the result is "not checked" (it never silently passes as "checked").

## 11. `LivenessSession`   (liveness_session.py)

Glue. `start(t)`, then for each frame `step(t, frame, faces)`:
```
cont = continuity.update(faces)
if not cont.ok: finish(fail, cont.failure_reason)
if cont.face != null: continuity.capture_reference(frame)       # only if the hook is connected
m = measure(cont.face)         # {ear (average of both eyes), yaw_ratio, face_width_ratio = face width / frame width}; null if no face or invalid
status = challenges.update(t, m, frame)
if status.done:
    if challenges failed: finish(fail, their reason)
    else if hook connected:
        identity = check_identity(current frame, or best_frame if no face now)
        if identity not checked:  finish(fail, "identity_unverifiable")
        if not same person:       finish(fail, "identity_changed")
    finish(pass)
```
`abort(t, reason)` ends the session with a failure (`user_quit`, `session_timeout`, `camera_read_failed`).

## 12. Decision: `pre_screen(results)` and `decide(results)`   (decision.py)

Input `CheckResults`: `mock_location` (bool, the OS flag), `gps_status`, `movement_flags`, `clock_flags`, `liveness_passed` (bool or null = not run), `match_ok` (bool or null), `attempt` (1 = first). Output `Decision{action, reasons, flags}`. Threshold: `max_attempts`.

`pre_screen` = stage 1 (location and anomalies only). It returns a Decision when the attempt already ends, or **null** meaning "now ask the worker for the liveness challenges". So an outside-the-site worker is not asked to blink.

```
limit_reached = attempt >= max_attempts
# evidence (reasons for the worker, flags for the administrator)
if mock_location:               reasons += mock_location;        flags += mock_location
if gps_status == outside:       reasons += outside_geofence
if movement_flags not empty:    reasons += suspicious_movement;  flags += the movement flags
if clock_flags not empty:       reasons += clock_tampering;      flags += the clock flags
if gps_status == weak_gps:      reasons += weak_gps
if liveness_passed == false:    reasons += liveness_failed;      flags += liveness_failed     # every failed attempt is flagged
if match_ok == false:           reasons += face_mismatch

# the decision (first rule that matches wins)
1. mock_location or outside      -> block                      (no retry)
2. any movement or clock flag    -> fallback                   (manual review)
3. weak_gps or liveness false or match false:
       if limit_reached:  reasons += retry_limit_reached
                          if weak_gps: flags += weak_gps;  if match false: flags += face_mismatch
                          -> fallback
       else               -> retry
4. (pre_screen stops here: return null)
5. liveness_passed == null -> ERROR;  match_ok == null -> ERROR
6. -> allow     (an allow never has flags)
```
Errors (unknown `gps_status`, `attempt < 1`, missing results) must be **loud**, never an `allow`.
Duplicates are removed from `reasons` and `flags`, order kept.

**`fallback` is not defined in the task plan.** Working definition: the app saves the record as **unverified** and a supervisor reviews it. **[AGREE]** with the team (contract section 8, item 9).

## 13. The attendance record (what is saved and later sent to the server)

One record per finished check-in attempt. **No camera picture and no embedding inside.** Real example produced by the prototype (simulated person, stub face match):
```json
{
  "record_id": "e608664a35d448c797d5d6a9265b8585",
  "worker_id": "W001",
  "site_id": "SITE-A",
  "timestamp_utc": "2026-12-09T20:54:35.476752+00:00",
  "decision": "allow",
  "verified": true,
  "reasons": [],
  "flags": [],
  "attempts": 1,
  "gps": {"lat": 29.9999754, "lon": 31.2000444, "accuracy_m": 6.2, "is_mock": false, "fixes_used": 60},
  "geofence": {"status": "inside", "distance_m": 5.07, "reason": "inside Demo Site A (5 m from centre)"},
  "movement": {"flags": [], "max_speed_mps": 0.22},
  "clock": {"flags": [], "skew_s": 0.0, "verified": true, "source": "server"},
  "liveness": {"passed": true, "challenges": ["blink", "turn_left"], "failure_reason": null,
               "duration_s": 1.57, "identity_checked": false, "identity_score": null},
  "face_match": {"score": 0.9, "match": true, "model_version": "stub-v0"},
  "using_stub_face_api": true
}
```
`liveness` is `null` when the attempt stopped before the challenges; `face_match` is `null` when liveness failed. `using_stub_face_api` is a prototype field: drop it in the app.
`verified` is true only for `allow`. A `fallback` record has `verified = false` and appears on the dashboard with its `flags`.

## 14. Porting checklist

1. Translate the functions in the order above (1 to 12). Keep **one config object** with the threshold names.
2. Load `docs/golden_vectors.json`, run every vector, fix until all match (floats: compare with a tolerance of 1e-6; `haversine` to 0.01 m).
3. Run the 8 GPS trace files through `check_movement` and compare the flags with `data/gps_traces/README.md`.
4. Replace MediaPipe-specific parts (eye and head measurements) as described in `docs/mapping.md`, then **re-tune on a real phone**.
5. Keep the vocabulary of section 0 exactly: the backend and dashboard rely on these strings.
6. Do not save pictures or embeddings in the record.
