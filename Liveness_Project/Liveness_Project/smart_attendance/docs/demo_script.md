# Demo script (task B27): final demo, about 10 minutes

## Before the demo (do it the day before, then again 30 minutes before)

- [ ] Laptop charged, webcam works, good light on your face, nothing else using the camera.
- [ ] `pip install -r requirements.txt` done; `python ai/liveness/download_model.py` done (model file exists).
- [ ] `python -m pytest` shows only green (and a few "skipped").
- [ ] Person A's real module connected? If yes: `set FACE_API_MODULE=...` is typed in the SAME terminal. If not, say clearly "the face match is a stub".
- [ ] Prepared: the EAR plot (B8), attack table, volunteer table, `docs/defended_undefended.md` open.
- [ ] A printed photo (and the phone video) ready, only if you really tested them in B17.
- [ ] Terminal font big. Commands in a text file to copy from.

## Script

| # | Time | What you do | What you say |
|---|---|---|---|
| 1 | 0:30 | Show the folder and `config.py`. | "My part decides if a check-in is allowed: location, liveness, movement and clock checks, and the final decision. All numbers are in one file." |
| 2 | 1:00 | `python -m pytest` | "Automatic tests. They check every rule, including the edge cases. I also broke the code on purpose in 22 places to check the tests notice." |
| 3 | 1:30 | `python ai/liveness/liveness_webcam.py` | "MediaPipe finds the face landmarks. EAR measures how open the eye is. Yaw shows where the nose is. FPS must be high enough not to miss a blink." Close eyes, turn left, turn right. |
| 4 | 1:00 | Show the EAR plot image. | "Each dip is a blink. The threshold sits between open and closed. I chose it from my own data." |
| 5 | 2:00 | `python ai/liveness/run_checkin.py --gps-trace ai/liveness/data/gps_traces/normal_walk.csv` | "Inside the site, no mock flag. The system asks 2 random challenges." Do them. "Result: ALLOW, the record is saved." |
| 6 | 1:30 | Same command with `outside_site.csv`, then `mock_flag.csv`, then `jump_50km.csv` | "Outside: blocked before any challenge. Mock location: blocked and flagged. Teleport: sent to manual review." |
| 7 | 1:00 | Failure case: do nothing during the challenge, or show the printed photo (only if tested). | "No response means timeout. Three failed attempts go to manual review, flagged for the supervisor." |
| 8 | 1:00 | Show the volunteer and attack tables. | "Real people pass X% of the time. Attacks fooled it Y% of the time. Here is where it is weak." |
| 9 | 0:30 | Show `docs/port_spec.md`, `mapping.md`, `golden_vectors.json`. | "The mobile developer can rewrite each function and prove it with these test vectors." |
| 10 | 0:30 | Show the limits section. | "It does not stop deepfakes, 3D masks, or signal-level GPS spoofing. We say it openly." |

If the webcam fails during the demo: `python ai/liveness/run_checkin.py --gps-trace ai/liveness/data/gps_traces/normal_walk.csv --simulate good` runs the same code with a simulated person. **Say it is a simulation.**

## Questions you may get (prepare your own answers, these are starting points)

* **Why EAR?** Simple, fast, works on a phone, does not depend on distance to the camera, from a published method [1].
* **Why random challenges?** A photo or old video cannot know what will be asked. Two different of three means at least one head turn.
* **What if a worker cannot blink or turn?** After 3 attempts the record goes to manual review (`fallback`).
* **What about deepfakes or 3D masks?** Out of scope; this is stated in the limits.
* **Why not only face recognition?** It cannot tell a live face from a photo of the face.
* **How do you catch fake GPS?** The OS mock flag (Android) plus movement patterns: jump, impossible speed, frozen, perfect accuracy. Signal-level spoofing cannot be seen by software.
* **How does the clock check work offline?** A monotonic clock the user cannot set plus an anchor from the last sync.
* **Where did the thresholds come from?** First guesses, then my EAR plot, failure notes and volunteer tests.
* **Is the prototype the final app?** No. The phone app is a port using the port spec; thresholds are re-tuned on a phone.
