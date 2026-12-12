# Mapping list (task B22): what changes when the prototype becomes a phone app

The prototype measures the face with **MediaPipe Face Landmarker on a webcam**. A phone app will probably measure it with a **phone library** that gives different numbers. This page lists every measurement that changes and **every threshold that must be re-tuned on a real phone**.

Legend: **verified** = I checked it (documentation or a test I ran). **guess** = my estimate, must be measured. **[AGREE]** = a decision for the mobile developer and Person B.

---

## 1. What the prototype uses (verified)

* MediaPipe **Tasks API** `FaceLandmarker` (Python package `mediapipe`, version 0.10.33 checked in December 2026). The older `mp.solutions.face_mesh` API **no longer exists** in that version. The model file `face_landmarker.task` is downloaded separately (`ai/liveness/download_model.py`).
* 478 landmarks per face. Used: right eye `33,160,158,133,153,144`, left eye `362,385,387,263,373,380`, nose tip `1`, right cheek edge `234`, left cheek edge `454` ("right/left" = the **person's** right/left).
* Checked on two real face photos (a test I ran, not a study): on an un-mirrored picture the person's right eye and right cheek are on the **left** side of the picture (`x33 < x133 < x362 < x263`, `x234 < x1 < x454`). A frontal photo gave EAR 0.31 and yaw ratio 0.48. A strongly turned photo (turned toward the right side of the picture = the person's left) gave yaw ratio 0.85 and the detector reported a **left** turn.
* Observation to remember: on that strongly turned photo EAR read 0.42 to 0.55 instead of about 0.31. **EAR is not reliable when the head is turned a lot.** The prototype only reads EAR for the blink challenge, when the person looks forward.

## 2. Measurements: prototype vs phone

| Quantity | Prototype (Python, MediaPipe) | Phone option 1: Google ML Kit Face Detection | Phone option 2: MediaPipe Face Landmarker on the phone |
|---|---|---|---|
| Eye openness | **EAR**, computed from 6 landmarks per eye. 0 = closed, about 0.3 = open. | **`leftEyeOpenProbability`, `rightEyeOpenProbability`**: 0.0 to 1.0. Only available when **classification** is enabled (`enableClassification: true` in the Flutter plugin). May be `null`. | Same landmarks as the prototype, so **EAR can be ported unchanged**. |
| Head turn | **Yaw ratio**: nose between the cheeks, 0.5 = straight. | **`headEulerAngleY`**: degrees. Per the ML Kit reference, positive Y = face turned toward the **right side of the image being processed**. | Same landmarks: yaw ratio unchanged. |
| Faces in view | `num_faces = 2` so a second person is noticed | detector returns a **list** of faces | `num_faces` option |
| Face box | box around all 478 landmarks | `boundingBox` | box around landmarks |
| Face identity over frames | position/size continuity (own code) | optional `trackingId` (`enableTracking`), **guess**: do not rely on it alone | own code |

* **[AGREE]** which library the app uses. If it is ML Kit, EAR does not exist and eye openness is a probability. If the app uses MediaPipe on the phone, most of the maths ports unchanged. Check the Flutter plugin you pick: `google_mlkit_face_detection` is a **community plugin around ML Kit** (it exposes `leftEyeOpenProbability`, `rightEyeOpenProbability`, `headEulerAngleY`, `boundingBox`, `trackingId`). Read its README for minimum OS versions.
* **Direction sign (must be verified on the device).** The prototype's rule: yaw ratio goes **up** when the person turns to **their own left**. ML Kit's positive Y points to the right side of the processed image. On an **un-mirrored** front-camera image the person's left appears on the right of the image, so **positive Y = person's left = ratio up**. If the camera pipeline mirrors the image (many front-camera previews do), the sign flips. **Test on the phone:** turn to YOUR left and check the sign, then set a single constant (the equivalent of `mirror_input`) in the app.
* **Do not compare the numbers.** An eye-open probability of 0.4 is not an EAR of 0.21. Record both on the phone (see section 5) and choose the threshold from the data.

## 3. Frame rate: change "frames" into milliseconds

All "frame count" thresholds assume the prototype's frame rate. A phone analysing a camera stream may run at a different (and varying) rate. **Port them as time (ms), not frames.** If the webcam really ran at 30 FPS (measure it with `liveness_webcam.py`), then:

| Threshold | Prototype (frames) | About (ms at 30 FPS) |
|---|---|---|
| `blink_min_closed_frames` | 2 | 67 |
| `blink_max_closed_frames` | 30 | 1000 |
| `blink_refractory_frames` | 3 | 100 |
| `yaw_hold_frames` | 3 | 100 |
| `neutral_hold_frames` | 3 | 100 |
| `max_face_lost_frames` | 15 | 500 |
| `multi_face_tolerance_frames` | 3 | 100 |

If the phone only analyses 10 to 15 frames per second, a blink of 100 to 150 ms may last only 1 or 2 frames: the minimum may need to be 1 frame (more noise) or you need a faster analysis path. **Measure the real rate on the target phones.**

## 4. Every threshold in `config.py`, and what to do on a phone

"Re-tune" = measure on a real phone with real people, then set the value. "Policy" = a rule decision, not a measurement. Values are in `ai/liveness/config.py`.

| Threshold | Meaning | On the phone |
|---|---|---|
| `max_gps_accuracy_m` | worst GPS accuracy trusted | **Re-tune**: phone GPS quality varies by model, sky view, site. Check real accuracy values on the sites. |
| `ear_threshold` | EAR below this = eye closed | **Replace**: becomes an eye-open-probability threshold (ML Kit) or stays an EAR (MediaPipe on phone). **Re-tune** (B8 method). |
| `ear_reopen_margin` | hysteresis for the above | **Re-tune** together with the threshold. |
| `blink_min_closed_frames` | shortest closure that counts | **Re-tune**, convert to ms (section 3). |
| `blink_max_closed_frames` | longest closure that counts | convert to ms. |
| `blink_refractory_frames` | ignore new closures after a blink | convert to ms. |
| `yaw_center` | yaw ratio when looking straight | If ML Kit: becomes 0 degrees. **Re-tune** per camera. |
| `yaw_turn_delta` | how far to turn | If ML Kit: becomes an angle in degrees. **guess:** a ratio change of 0.15 is roughly a 20 to 25 degree turn in a simple head model (not measured). **Re-tune.** |
| `yaw_neutral_band` | "looking straight" tolerance | **Re-tune** (also used to choose the best frame). |
| `yaw_hold_frames` | turn must last this long | convert to ms. |
| `neutral_hold_frames` | must look straight this long first | convert to ms. |
| `mirror_input` | flip left/right | **Verify the sign** on the device (section 2). |
| `challenge_count` | number of random challenges | Policy (security vs annoyance). |
| `challenge_timeout_s` | time per challenge | **Re-tune**: phones may need a longer time to start the camera and show the prompt. |
| `fail_on_wrong_direction` | turning the wrong way fails at once | Policy, decide after the attack and volunteer tests (B17, B19). |
| `max_face_lost_frames` | face may be missing this long | **Re-tune**, convert to ms. Phones lose the face more often when the head turns. |
| `multi_face_tolerance_frames` | second face allowed for this long | convert to ms. Policy (strictness). |
| `max_center_jump_ratio` | face must not teleport (fraction of face width per frame) | **Re-tune**: depends on frame rate and the library's box. |
| `max_size_change_ratio` | face must not suddenly change size | **Re-tune**: ML Kit's box is not the same as the landmark box. |
| `identity_min_similarity` | same-person score between start and end | **Set with Person A** from the real model. |
| `max_attempts` | attempts before manual review | Policy. |
| `max_speed_mps` | impossible speed | Policy; probably the same (check vehicle speeds at real sites). |
| `jump_distance_m` | a hop this long is a "jump" | probably the same. |
| `frozen_min_samples` | identical fixes in a row | **Re-tune**: depends on the phone's GPS update rate (the prototype assumes about 1 per second). |
| `frozen_min_duration_s` | ... lasting at least this long | **Re-tune** with the above. |
| `frozen_max_spread_m` | closer than this = "identical" | probably the same. |
| `perfect_accuracy_m` | accuracy better than this all the time is not real | **Re-tune**: check what good phones really report outdoors. |
| `perfect_accuracy_min_samples` | readings needed to judge | depends on the GPS update rate. |
| `clock_max_skew_s` | allowed device vs server clock difference | Policy. |
| `min_fps` | minimum acceptable analysis frame rate | **Measure** on the target phones; decides if the thresholds above are even usable. |

## 5. Re-tuning procedure on a phone

1. Build a debug screen that logs, per analysed frame: time, eye value, head angle, face box, number of faces. Save as CSV.
2. Repeat tasks B8 and B11 on the phone: record blinks, make the plot, choose the eye threshold from the data; try safety glasses, dim light, distance, angles.
3. Repeat B19 (volunteers) on the phone with the final thresholds. The pass rate on the phone is the one that counts.
4. Copy the final numbers into the app's config and **regenerate** `docs/golden_vectors.json` only for the logic that did not change.

## 6. GPS, mock flag, clock, randomness

| Topic | Prototype | Android | iOS | Flutter notes |
|---|---|---|---|---|
| Mock location flag (`is_mock`) | a column in the trace file | `Location.isMock()` (API 31 and later). `isFromMockProvider()` is deprecated since API 31 and exists from API 18. | native API exists from iOS 15 (`CLLocation.sourceInformation`, `isSimulatedBySoftware`): **check Apple's documentation**; it needs a platform channel. | `geolocator`: `Position.isMocked` works on **Android only**, on iOS it is always `false`. So with that plugin, **mock detection is Android-only**. |
| GPS fix: lat, lon, accuracy, time | trace CSV | `Location` | `CLLocation` | `geolocator` `Position` |
| Wall clock | `time.time()` | `System.currentTimeMillis()` | `Date()` | `DateTime.now()` |
| Monotonic clock | `time.monotonic()` | `SystemClock.elapsedRealtime()` (keeps counting in deep sleep, **restarts at reboot**) | `systemUptime` (check) | `Stopwatch` does not survive an app restart: use a platform channel for the OS value, and **save the anchor** (server time, wall time, monotonic time) in local storage. |
| Detect a reboot | monotonic value goes backwards | compare the saved value; also check the Android boot counter (**guess**, verify) | similar | the prototype treats "monotonic went backwards" as reboot |
| Secure random for the challenges | `random.SystemRandom` | `SecureRandom` | `SystemRandomNumberGenerator` | `Random.secure()` |

The mock flag and the clock anchor **can only be tested on a real phone**. The prototype takes them as plain inputs; the logic around them is unit-tested.

## 7. What does NOT change

The decision table, the vocabulary (`port_spec.md` section 0), the geofence maths, the GPS movement checks, the clock check logic, the challenge flow and the record format stay the same. Use `docs/golden_vectors.json` to prove it.
