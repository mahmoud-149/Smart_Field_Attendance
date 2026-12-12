# End-to-end test and bug list (tasks S7 / B25, day 13)

First run the automatic tests (`python -m pytest`). Then run these scenarios **with the real webcam**, with Person A's real module connected (`FACE_API_MODULE`). Tick the result and write every bug below.

## Scenarios

| # | Command / action | Expected | Result (pass / fail) | Bug id |
|---|---|---|---|---|
| 1 | `run_checkin.py --gps-trace .../normal_walk.csv`, do the challenges | ALLOW, record saved | | |
| 2 | same, but do nothing | 3 attempts, FALLBACK, flag `liveness_failed` | | |
| 3 | same, turn the WRONG way | no pass (or `wrong_direction` if strict) | | |
| 4 | a second person stands behind you | fails with `multiple_faces` | | |
| 5 | cover the camera for 2 seconds | fails with `face_lost` | | |
| 6 | press `q` during the challenge | ends with `user_quit`, no crash | | |
| 7 | `.../outside_site.csv` | BLOCK, challenges not shown | | |
| 8 | `.../mock_flag.csv` | BLOCK, flag `mock_location` | | |
| 9 | `.../jump_50km.csv` | FALLBACK, flag `location_jump` | | |
| 10 | `.../frozen_location.csv` | FALLBACK, flag `frozen_location` | | |
| 11 | `.../impossible_speed.csv` | FALLBACK, flag `impossible_speed` | | |
| 12 | `.../perfect_accuracy.csv` | FALLBACK, flag `perfect_accuracy` | | |
| 13 | `.../weak_gps.csv` | 3 attempts, FALLBACK, flag `weak_gps` | | |
| 14 | `--device-clock-offset-s 3600` | FALLBACK, flag `clock_skew` | | |
| 15 | `--device-clock-offset-s 3600 --offline` | FALLBACK, flag `clock_skew`, source `anchor` | | |
| 16 | A's real module: a different person (someone who is not enrolled) | face mismatch, retry, then FALLBACK | | |
| 17 | A's real module: the enrolled person | ALLOW, `identity_checked: true` in the record | | |
| 18 | swap people in front of the camera DURING the challenge | fails (`face_jump` or `identity_changed`) | | |
| 19 | camera used by another program | clear error message, no crash | | |
| 20 | model file missing | clear message telling you to run `download_model.py` | | |
| 21 | open the record file | no picture, no embedding inside | | |

## Bug table

| Bug id | Date | Found by | Steps to reproduce | Expected | Actual | Severity (high / medium / low) | Owner (A / B / backend / mobile) | Status | Fixed in |
|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | |
