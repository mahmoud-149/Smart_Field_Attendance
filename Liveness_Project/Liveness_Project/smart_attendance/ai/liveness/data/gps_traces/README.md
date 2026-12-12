# Fake GPS trace files (task B14)

Made by `python ai/liveness/make_gps_traces.py` (fixed seed: same files every time). **They are fake on purpose.**
Demo site: `SITE-A`, centre 30.0000 N, 31.2000 E, radius 150 m (`data/demo_sites.json`).

Columns: `timestamp_s, latitude, longitude, accuracy_m, is_mock`

| File | What it imitates | What `check_movement()` / the checks must say |
|---|---|---|
| `normal_walk.csv` | a worker walking 1.4 m/s inside the site, normal GPS noise | no flags, inside the site |
| `jump_50km.csv` | 30 s far away, then the position teleports into the site | `location_jump` |
| `frozen_location.csv` | the exact same coordinates 30 times | `frozen_location` |
| `impossible_speed.csv` | moving 100 m/s (360 km/h) | `impossible_speed` |
| `perfect_accuracy.csv` | phone claims 0.5 to 1.0 m accuracy all the time | `perfect_accuracy` |
| `mock_flag.csv` | a normal walk, but the OS says "mocked" (`is_mock = 1`) | no movement flags; the mock flag blocks the check-in |
| `outside_site.csv` | a normal walk about 500 m from the site | no flags; geofence says `outside` |
| `weak_gps.csv` | inside the site but accuracy 80 to 200 m | no flags; geofence says `weak_gps` |

`tests/test_movement_checks.py` checks every row of this table automatically.

To use a real recording later: write the same columns (one reading per line) from a real phone log and pass the file with `--gps-trace`.
