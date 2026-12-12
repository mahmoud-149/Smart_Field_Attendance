# Failure notes (task B11): where do the blink and head-turn detectors fail?

**Empty template + protocol.** Fill it from your own tests with different people, safety glasses, distances and angles. Do this on day 5 (and again after tuning).

## 1. What to test

For each row below do at least 10 attempts of the **blink** and 10 of **each head turn**:

| Variable | Values to try |
|---|---|
| Person | at least 3 different people (different eye shape, skin, glasses habit) |
| Glasses | none, normal glasses, **safety glasses** (clear, tinted) |
| Light | normal, dim, bright light behind the person (window), light from one side |
| Distance | close (30 cm), normal (60 cm), far (1 m) |
| Angle | camera slightly above / below the face, face slightly rotated, camera tilted |
| Movement | slow blink, fast blink, double blink, slow turn, small turn, large turn |

## 2. How to run (each attempt is logged to a CSV)

```
python ai/liveness/trial_runner.py --participant P01 --condition safety_glasses --attempts 10 --out trials/failure_tests.csv
python ai/liveness/trial_runner.py --participant P01 --condition dim_light      --attempts 10 --out trials/failure_tests.csv
```
For a closer look at the raw numbers use `liveness_webcam.py` (live EAR and yaw values on the screen) and `record_ear.py` (EAR plot).

```
python ai/liveness/summarize_trials.py trials/failure_tests.csv
```

## 3. Notes table (one row per finding)

| Date | Who | Condition | Detector (blink / turn left / turn right) | Attempts | Failures | What the numbers showed (EAR / yaw values) | Guess at the cause | Fix idea |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

## 4. What I already know (observation during development, NOT a study)

* On one strongly turned photo EAR read 0.42 to 0.55 instead of about 0.31 for the frontal photo. EAR drifts when the head is turned a lot, so the prototype only reads EAR for the blink challenge.
* Things that usually break eye-based blink detection: glasses reflections, eyes half closed, very dim light, eyes looking down at a phone, camera below the face.
* Things that usually break the yaw ratio: hair covering a cheek, a camera very close to the face (distortion), a hat or helmet strap across the cheek.
  *Test each of these. Do not assume.*

## 5. Summary to carry into the report

* Where the detectors work well:
* Where they fail, and how often:
* Which thresholds I changed because of this (old to new, and why):
