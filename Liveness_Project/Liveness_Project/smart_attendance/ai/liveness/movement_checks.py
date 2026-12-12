"""
movement_checks.py  --  task B14
================================
Looks at a short GPS trace (a list of GPS readings over time) and flags
patterns that real phones do not produce but fake-GPS tools do:

    location_jump      the position teleports (e.g. 50 km in one second)
    impossible_speed   the position moves faster than any worker can
    frozen_location    the position never changes at all (real GPS always jitters)
    perfect_accuracy   the reported accuracy is always implausibly good

A trace with no flags is considered normal.

Trace file format (CSV, header required, see data/gps_traces/):
    timestamp_s,latitude,longitude,accuracy_m,is_mock
`is_mock` is the Android "mock location" flag (Location.isMock). It is just an
INPUT here: it can only be produced by a real Android phone (see task B15).
"""
from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Sequence, Tuple, Union

from ai.liveness.config import CONFIG, Config
from ai.liveness.geofence import haversine

FLAG_LOCATION_JUMP = "location_jump"
FLAG_IMPOSSIBLE_SPEED = "impossible_speed"
FLAG_FROZEN_LOCATION = "frozen_location"
FLAG_PERFECT_ACCURACY = "perfect_accuracy"

_MIN_DT_S = 0.001  # avoids division by zero when two fixes share a timestamp


@dataclass(frozen=True)
class GpsFix:
    """One GPS reading."""
    t_s: float            # time in seconds (any consistent origin)
    lat: float
    lon: float
    accuracy_m: float     # GPS accuracy radius in metres
    is_mock: bool = False  # OS mock-location flag


@dataclass(frozen=True)
class MovementResult:
    flags: Tuple[str, ...]
    max_speed_mps: float
    details: Dict[str, object]

    @property
    def suspicious(self) -> bool:
        return bool(self.flags)


def load_gps_trace(path: Union[str, Path]) -> List[GpsFix]:
    """Read a trace CSV (see the module docstring for the format)."""
    fixes: List[GpsFix] = []
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            fixes.append(GpsFix(
                t_s=float(row["timestamp_s"]),
                lat=float(row["latitude"]),
                lon=float(row["longitude"]),
                accuracy_m=float(row["accuracy_m"]),
                is_mock=str(row.get("is_mock", "0")).strip().lower() in ("1", "true", "yes"),
            ))
    return fixes


def has_mock_flag(fixes: Sequence[GpsFix]) -> bool:
    """True if ANY fix was marked as a mock location by the operating system."""
    return any(f.is_mock for f in fixes)


def _find_frozen_run(fixes: Sequence[GpsFix], cfg: Config) -> Tuple[int, float]:
    """Longest run of consecutive fixes that all stay within frozen_max_spread_m
    of the run's first fix. Returns (run_length, run_duration_s) of the best run
    that satisfies BOTH the sample-count and duration minimums, else (0, 0.0)."""
    n = len(fixes)
    i = 0
    best = (0, 0.0)
    while i < n:
        j = i
        while (j + 1 < n and
               haversine(fixes[i].lat, fixes[i].lon, fixes[j + 1].lat, fixes[j + 1].lon)
               <= cfg.frozen_max_spread_m):
            j += 1
        length = j - i + 1
        duration = fixes[j].t_s - fixes[i].t_s
        if (length >= cfg.frozen_min_samples and duration >= cfg.frozen_min_duration_s
                and length > best[0]):
            best = (length, duration)
        i = j + 1
    return best


def check_movement(fixes: Sequence[GpsFix], cfg: Config = CONFIG) -> MovementResult:
    """Flag the bad patterns described in the module docstring."""
    ordered = sorted(fixes, key=lambda f: f.t_s)
    flags: List[str] = []
    details: Dict[str, object] = {"n_fixes": len(ordered)}
    max_speed = 0.0
    jump = impossible = False

    for idx in range(1, len(ordered)):
        a, b = ordered[idx - 1], ordered[idx]
        dt = max(b.t_s - a.t_s, _MIN_DT_S)
        dist = haversine(a.lat, a.lon, b.lat, b.lon)
        # Both fixes have an error circle. Movement smaller than the two circles
        # added together could be pure GPS noise, so only the EXCESS counts.
        excess = dist - (a.accuracy_m + b.accuracy_m)
        if excess <= 0:
            continue
        speed = excess / dt
        max_speed = max(max_speed, speed)
        if speed > cfg.max_speed_mps:
            if dist >= cfg.jump_distance_m:
                jump = True
                details.setdefault("jump_at_index", idx)
            else:
                impossible = True
                details.setdefault("impossible_speed_at_index", idx)

    if jump:
        flags.append(FLAG_LOCATION_JUMP)
    if impossible:
        flags.append(FLAG_IMPOSSIBLE_SPEED)

    run_len, run_dur = _find_frozen_run(ordered, cfg)
    if run_len:
        flags.append(FLAG_FROZEN_LOCATION)
        details["frozen_run"] = {"samples": run_len, "duration_s": run_dur}

    if (len(ordered) >= cfg.perfect_accuracy_min_samples
            and all(f.accuracy_m <= cfg.perfect_accuracy_m for f in ordered)):
        flags.append(FLAG_PERFECT_ACCURACY)

    return MovementResult(tuple(flags), max_speed, details)
