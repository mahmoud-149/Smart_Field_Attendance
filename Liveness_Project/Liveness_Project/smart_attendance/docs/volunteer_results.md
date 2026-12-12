# Volunteer test (task B19): do REAL people pass?

**Empty template + protocol.** This decides how annoying the system is: if real workers fail often, they will hate it (and supervisors will drown in manual reviews).

## 1. Plan (suggestion from the task plan: 10 people, 5 to 10 attempts each, days 9 to 10)

Per volunteer, for example 15 attempts: 5 normal light, 5 with **safety glasses**, 5 in **dim light**.
* Get **consent** first (see `shared/data/README.md`). Use codes P01, P02, ... never names in the files.
* Explain nothing about the "tricks": say only "do what the screen asks".
* Use the **final** thresholds (after B18). Write down the values.
* Do not coach during attempts. Note anything odd in `--notes`.

```
python ai/liveness/trial_runner.py --participant P01 --condition normal         --attempts 5 --out trials/volunteers.csv
python ai/liveness/trial_runner.py --participant P01 --condition safety_glasses  --attempts 5 --out trials/volunteers.csv
python ai/liveness/trial_runner.py --participant P01 --condition dim_light       --attempts 5 --out trials/volunteers.csv
python ai/liveness/summarize_trials.py trials/volunteers.csv --out docs/volunteer_table.md
```

## 2. Results table (paste from `volunteer_table.md`)

| Condition | Attempts | Passed | Pass rate | 95% CI | BPCER (real people wrongly rejected) |
|---|---|---|---|---|---|
| normal | | | | | |
| safety_glasses | | | | | |
| dim_light | | | | | |
| **All** | | | | | |

BPCER = the share of real attempts wrongly rejected (term from ISO/IEC 30107-3). It is 1 minus the pass rate.

Per person: see the second table the tool prints. Look for **one person who fails a lot**: that is often a threshold that does not fit their face, or a camera/lighting issue.

## 3. Questions to answer in the report

* What target did the team set? (a suggestion to decide together: "at least 9 of 10 real attempts pass". Write your own.)
* Do real people pass within the target? In which condition do they fail most?
* The most common failure reasons (the tool prints them): are they timeouts on one challenge type?
* Did anybody fail **all** their attempts? Why? What would that worker do in real life (this is what `fallback` is for)?
* How long does a successful check-in take (the `duration_s` column)?

## 4. Thresholds used for this round

| Name | Value |
|---|---|
| `ear_threshold` | |
| `yaw_turn_delta` | |
| `challenge_timeout_s` | |
| `challenge_count` | |
| `fail_on_wrong_direction` | |
| others changed from the defaults | |
