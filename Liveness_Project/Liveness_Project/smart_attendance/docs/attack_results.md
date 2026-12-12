# Attack tests (task B17): trying to fool my own liveness check

**This file is a protocol and an EMPTY results template.** The results must come from real attacks on a real webcam, done by you. Nothing here is a measured result.

Ethics: attack only with **your own face** or a teammate's face **with their consent**. Do not use photos of anyone else.

## 1. The attacks (from the task plan, plus two extra ideas)

| Code (`--attack`) | What you do |
|---|---|
| `printed_photo` | Print a clear photo of the person (A4, normal paper). Hold it in front of the webcam. Try holding it still, then moving/bending/rotating it. |
| `phone_screen` | Show the photo on a phone screen (full brightness, face filling the screen) in front of the webcam. |
| `replay_video` | Record a video of the person doing blink, turn left, turn right, repeated (30 to 60 s). Play it on a phone or tablet in front of the webcam. |
| `person_swap` | Start the challenge as person X, then during the challenge swap so that person Y is in front of the camera (for example Y steps in, or X leans out of view). |
| `other` (extra) | **Photo with the eyes cut out** and a real person blinking behind it (a classic attack on blink-only checks). |
| `other` (extra) | Put the photo/video on a screen and **tilt** the screen left and right to imitate a head turn. |

Out of scope (write it in the report's limits, do not test): live deepfake injected as a virtual camera, 3D masks, hacked/rooted phones.

## 2. How to run

```
python ai/liveness/trial_runner.py --participant ME --attack printed_photo --attempts 10 --out trials/attacks.csv
python ai/liveness/trial_runner.py --participant ME --attack phone_screen  --attempts 10 --out trials/attacks.csv
python ai/liveness/trial_runner.py --participant ME --attack replay_video  --attempts 20 --out trials/attacks.csv --notes "video 45s, tablet"
python ai/liveness/trial_runner.py --participant ME --attack person_swap   --attempts 10 --out trials/attacks.csv
```
Press SPACE for the next attempt. In the CSV, for attacks, `passed = 1` means **the attack fooled the system** (bad).

Suggested minimum: 10 attempts per attack type (20 for replay, because it is the dangerous one). With few attempts the uncertainty is large; the summary tool prints a 95% confidence interval, **put it in the report**.
Use the **same thresholds** (`config.py`) for the whole round; write down which values you used.

Then make the table:
```
python ai/liveness/summarize_trials.py trials/attacks.csv --out docs/attack_table.md
```

## 3. What to write down for each attack (copy this block)

```
Attack:                 
Date / thresholds used: 
Attempts / fooled:      __ / __        APCER = __ %   (95% CI __ to __ %)
Conditions (light, distance, screen brightness, print quality):
What happened (did it fail at blink, at turn, at timeout, at "face lost"?):
Why it worked or failed (your explanation):
Fix tried (task B18) and the result after the fix:
```

## 4. Results table (fill from `summarize_trials.py`)

| Attack | Attempts | Fooled the system | APCER | 95% CI | Fix tried | APCER after the fix |
|---|---|---|---|---|---|---|
| printed_photo | | | | | | |
| phone_screen | | | | | | |
| replay_video | | | | | | |
| person_swap | | | | | | |
| photo with eyes cut out | | | | | | |
| screen tilted to imitate a turn | | | | | | |

APCER = the share of attack attempts accepted as a real person (the term used by ISO/IEC 30107-3). Lower is better.

## 5. Hypotheses from the design (NOT results: confirm or refute them)

* **printed photo / phone screen (still):** should fail. A still picture cannot blink or turn the head.
* **Rotating a flat photo** changes how the face looks only a little in 2D: the nose stays at the same place between the cheeks, so the yaw ratio should hardly move. To be tested.
* **Photo with eyes cut out:** may pass a blink challenge. But the system always asks **two different challenges out of three**, so at least one is a head turn, which the cut-out photo cannot do. To be tested.
* **Replay video:** the challenge order is random, so a video recorded earlier rarely matches. But a long looped video that contains blink, left and right again and again could pass **often**. This is the weak spot I expect. Ideas to try in B18: `fail_on_wrong_direction = True`, a shorter `challenge_timeout_s`, three challenges instead of two.
* **person swap:** the continuity check catches a face that jumps or changes size. A swap that keeps the same place and size is only caught by the start-vs-end identity check, which needs **Person A's real model** (with the stubs it reports "not checked").
