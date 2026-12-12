"""
make_gps_traces.py  --  task B14 (the fake GPS files)
=====================================================
Creates small CSV files in data/gps_traces/. They are FAKE on purpose: they
imitate what a real phone does (normal_walk) and what GPS-faking tools do
(everything else), so that check_movement() can be tested.

    python ai/liveness/make_gps_traces.py

Fixed random seed -> the same files every time.
Demo site used: SITE-A at 30.0000 N, 31.2000 E, radius 150 m (data/demo_sites.json).
"""
from __future__ import annotations

import csv
import math
import sys
from pathlib import Path

import numpy as np

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

OUT_DIR = Path(__file__).resolve().parent / "data" / "gps_traces"
SITE_LAT, SITE_LON = 30.0000, 31.2000
METRES_PER_DEGREE = 111_195.08          # length of 1 degree of latitude


def offset(lat: float, lon: float, north_m: float, east_m: float):
    """Move a GPS point by some metres north / east (fine for small distances)."""
    return (lat + north_m / METRES_PER_DEGREE,
            lon + east_m / (METRES_PER_DEGREE * math.cos(math.radians(lat))))


def write(name: str, rows) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with open(OUT_DIR / name, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["timestamp_s", "latitude", "longitude", "accuracy_m", "is_mock"])
        for t, lat, lon, acc, mock in rows:
            writer.writerow([f"{t:.1f}", f"{lat:.7f}", f"{lon:.7f}", f"{acc:.1f}", int(mock)])


def walk(rng, n, start_north, start_east, speed_north=0.0, speed_east=0.0, noise_m=3.0,
         acc_range=(4.0, 12.0), mock=False, t0=0.0):
    """A person moving in a straight line, one fix per second, with GPS noise."""
    rows = []
    for i in range(n):
        north = start_north + speed_north * i + rng.normal(0, noise_m)
        east = start_east + speed_east * i + rng.normal(0, noise_m)
        lat, lon = offset(SITE_LAT, SITE_LON, north, east)
        rows.append((t0 + i, lat, lon, float(rng.uniform(*acc_range)), mock))
    return rows


def main() -> None:
    rng = np.random.default_rng(2026)

    # 1. normal walk: starts 80 m south of the site centre, walks north at 1.4 m/s -> inside the site
    write("normal_walk.csv", walk(rng, 60, -80, 0, speed_north=1.4))

    # 2. sudden 50 km jump: 30 s far away, then the position teleports into the site
    far = walk(rng, 30, 50_000, 0)
    near = walk(rng, 30, 0, 0, t0=30.0)
    write("jump_50km.csv", far + near)

    # 3. frozen location: the exact same coordinates 30 times (real GPS always jitters)
    lat, lon = offset(SITE_LAT, SITE_LON, 20, 15)
    write("frozen_location.csv",
          [(i, lat, lon, float(rng.uniform(5, 8)), False) for i in range(30)])

    # 4. impossible speed: moving east at 100 m/s (360 km/h), ending at the site centre
    write("impossible_speed.csv", walk(rng, 30, 0, -2_900, speed_east=100.0, noise_m=1.0, acc_range=(5, 8)))

    # 5. always-perfect accuracy: normal movement but the phone claims 0.5-1.0 m accuracy all the time
    write("perfect_accuracy.csv", walk(rng, 40, -30, 0, speed_north=1.0, noise_m=0.4, acc_range=(0.5, 1.0)))

    # 6. mock flag: a normal walk, but the OS says "this location is mocked"
    write("mock_flag.csv", walk(rng, 40, -30, 0, speed_north=1.0, mock=True))

    # 7. outside the site: a normal walk about 500 m south of the site centre
    write("outside_site.csv", walk(rng, 40, -520, 0, speed_north=1.0))

    # 8. weak GPS: inside the site but the accuracy is 80-200 m
    write("weak_gps.csv", walk(rng, 40, -30, 0, speed_north=1.0, noise_m=20.0, acc_range=(80.0, 200.0)))

    print(f"Wrote 8 trace files to {OUT_DIR}")


if __name__ == "__main__":
    main()
