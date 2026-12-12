"""
make_golden_vectors.py  --  helps task B21 (port spec) and the mobile developer
==============================================================================
Writes  docs/golden_vectors.json : a list of INPUT -> EXPECTED OUTPUT pairs,
produced by running the real Python code.

Why: when the mobile developer rewrites a function in Dart or Kotlin, the
fastest way to prove the port is right is to feed the SAME inputs and compare
with the SAME expected outputs. If all vectors match, the port behaves like the
Python prototype.

The file also stores the config values it was generated with ("config"), so
the vectors stay valid even if you tune config.py later. Regenerate them
after your final tuning (task B18):

    python ai/liveness/make_golden_vectors.py
"""
from __future__ import annotations

import itertools
import json
import random
import sys
from dataclasses import asdict, replace
from pathlib import Path
from typing import Callable, Dict, List, Tuple

import numpy as np

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ai.liveness.blink import BlinkDetector
from ai.liveness.challenge import ChallengeManager, Measurement
from ai.liveness.clock_checks import ClockAnchor, check_clock
from ai.liveness.config import CONFIG, Config
from ai.liveness.continuity import ContinuityTracker
from ai.liveness.decision import CheckResults, decide
from ai.liveness.ear import eye_aspect_ratio
from ai.liveness.geofence import Site, evaluate_location, haversine, inside_site
from ai.liveness.head_turn import HeadTurnDetector, yaw_ratio
from ai.liveness.landmarks import FaceObservation
from ai.liveness.movement_checks import GpsFix, check_movement, load_gps_trace

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "golden_vectors.json"
TRACES = Path(__file__).resolve().parent / "data" / "gps_traces"
DT = 1 / 30
DUMMY_FRAME = np.zeros((2, 2, 3), dtype=np.uint8)


# ======================================================================
# compute functions: (input dict, config) -> expected output
# ======================================================================
def _site(d: dict) -> Site:
    return Site(d["site_id"], d["name"], d["lat"], d["lon"], d["radius_m"], d["active"])


def c_haversine(i, cfg):
    return round(haversine(i["lat1"], i["lon1"], i["lat2"], i["lon2"]), 3)


def c_inside_site(i, cfg):
    return inside_site(i["lat"], i["lon"], i["accuracy_m"], _site(i["site"]), i["max_accuracy_m"])


def c_evaluate_location(i, cfg):
    r = evaluate_location(i["lat"], i["lon"], i["accuracy_m"], [_site(s) for s in i["sites"]], i["max_accuracy_m"])
    return {"status": r.status, "site_id": r.site.site_id if r.site else None,
            "distance_m": None if r.distance_m is None else round(r.distance_m, 3)}


def c_ear(i, cfg):
    return round(eye_aspect_ratio(np.array(i["points"], dtype=float)), 6)


def c_blink(i, cfg):
    d = BlinkDetector(cfg)
    return [k for k, e in enumerate(i["ears"]) if d.update(e)]


def c_yaw_ratio(i, cfg):
    pts = np.zeros((478, 2))
    pts[1, 0], pts[234, 0], pts[454, 0] = i["nose_x"], i["right_cheek_x"], i["left_cheek_x"]
    r = yaw_ratio(pts, mirror=i["mirror"])
    return None if r != r else round(r, 6)


def c_head_turn(i, cfg):
    d = HeadTurnDetector(cfg)
    out = []
    for k, ratio in enumerate(i["ratios"]):
        event = d.update(ratio)
        if event:
            out.append([k, event])
    return out


def _fixes(rows):
    return [GpsFix(f[0], f[1], f[2], f[3], bool(f[4])) for f in rows]


def c_movement(i, cfg):
    return {"flags": list(check_movement(_fixes(i["fixes"]), cfg).flags)}


def c_movement_file(i, cfg):
    return {"flags": list(check_movement(load_gps_trace(TRACES / i["file"]), cfg).flags)}


def c_clock(i, cfg):
    a = i["anchor"]
    anchor = None if a is None else ClockAnchor(a["server_time_s"], a["device_wall_s"], a["monotonic_s"])
    r = check_clock(i["device_wall_s"], i["monotonic_s"], i["server_time_s"], anchor, cfg)
    return {"flags": list(r.flags), "skew_s": None if r.skew_s is None else round(r.skew_s, 3),
            "verified": r.verified, "source": r.source}


def c_decide(i, cfg):
    try:
        d = decide(CheckResults(mock_location=i["mock_location"], gps_status=i["gps_status"],
                                movement_flags=tuple(i["movement_flags"]), clock_flags=tuple(i["clock_flags"]),
                                liveness_passed=i["liveness_passed"], match_ok=i["match_ok"],
                                attempt=i["attempt"]), cfg)
    except ValueError:
        return {"error": "ValueError"}
    return {"action": d.action, "reasons": list(d.reasons), "flags": list(d.flags)}


def c_challenge(i, cfg):
    cfg2 = replace(cfg, **i.get("config_overrides", {}))
    m = ChallengeManager(cfg2, rng=random.Random(0))
    m.start(0.0, i["challenges"])
    done_at = None
    for k, (t, ear, yaw, fw) in enumerate(i["frames"]):
        meas = None if ear is None or yaw is None else Measurement(ear, yaw, fw)
        if m.update(t, meas, DUMMY_FRAME).done:
            done_at = k
            break
    r = m.result
    return {"done_at_frame": done_at, "passed": None if r is None else r.passed,
            "failure_reason": None if r is None else r.failure_reason,
            "has_best_frame": bool(r is not None and r.best_frame is not None)}


def _face(cx, cy, w):
    pts = np.array([[cx - w / 2, cy - w / 2], [cx + w / 2, cy + w / 2]], dtype=float)
    return FaceObservation(pts, 640, 480)


def c_continuity(i, cfg):
    t = ContinuityTracker(cfg)
    for k, faces in enumerate(i["frames"]):
        s = t.update([_face(*f) for f in faces])
        if not s.ok:
            return {"failed_at_frame": k, "failure_reason": s.failure_reason}
    return {"failed_at_frame": None, "failure_reason": None}


COMPUTE: Dict[str, Callable] = {
    "haversine": c_haversine, "inside_site": c_inside_site, "evaluate_location": c_evaluate_location,
    "eye_aspect_ratio": c_ear, "blink_detector": c_blink, "yaw_ratio": c_yaw_ratio,
    "head_turn_detector": c_head_turn, "check_movement": c_movement, "check_movement_trace_files": c_movement_file,
    "check_clock": c_clock, "decide": c_decide, "challenge_manager": c_challenge, "continuity_tracker": c_continuity,
}


# ======================================================================
# the inputs
# ======================================================================
SITE_A = {"site_id": "S-A", "name": "Site A", "lat": 30.0, "lon": 31.2, "radius_m": 100.0, "active": True}
SITE_B = {"site_id": "S-B", "name": "Site B", "lat": 30.05, "lon": 31.3, "radius_m": 200.0, "active": True}
SITE_OFF = {"site_id": "S-X", "name": "Closed", "lat": 30.0, "lon": 31.2, "radius_m": 100.0, "active": False}
M_PER_DEG = 111_195.08


def north(metres: float) -> float:
    return round(30.0 + metres / M_PER_DEG, 7)


def _r(x, n=4):
    return round(float(x), n)


def _segments(segments):
    """[(n_frames, ear, yaw), ...] -> challenge frames [[t, ear, yaw, face_width_ratio], ...] at 30 FPS."""
    frames, k = [], 0
    for n, ear, yaw in segments:
        for _ in range(n):
            frames.append([round(k * DT, 4), ear, yaw, 0.3])
            k += 1
    return frames


def random_ear_sequence(seed: int, n: int = 300, blinks: int = 6, dips: int = 3, none_gap: int = 0,
                        long_closure: int = 0):
    rng = np.random.default_rng(seed)
    ears = [_r(0.30 + rng.normal(0, 0.01)) for _ in range(n)]
    starts = sorted(rng.choice(np.arange(10, n - 40, 30), size=blinks, replace=False).tolist())
    for s in starts:
        length = int(rng.integers(2, 9))
        for k in range(length):
            ears[s + k] = _r(0.08 + rng.normal(0, 0.02))
    for _ in range(dips):                                   # single-frame noise dips
        ears[int(rng.integers(5, n - 5))] = 0.12
    if none_gap:
        g = int(rng.integers(20, n - 20))
        for k in range(none_gap):
            ears[g + k] = None
    if long_closure:
        for k in range(long_closure):
            ears[n - 80 + k] = _r(0.06 + rng.normal(0, 0.01))
    return ears


def yaw_script(seed: int):
    rng = np.random.default_rng(seed)
    noise = lambda: float(rng.normal(0, 0.008))
    ratios = [_r(0.5 + noise()) for _ in range(10)]
    ramp = lambda a, b, n: [_r(a + (b - a) * (k + 1) / n + noise()) for k in range(n)]
    ratios += ramp(0.5, 0.72, 8) + [_r(0.72 + noise()) for _ in range(8)] + ramp(0.72, 0.5, 8)       # left turn
    ratios += [_r(0.5 + noise()) for _ in range(6)] + [0.80]                                          # one-frame spike
    ratios += [_r(0.5 + noise()) for _ in range(6)] + [_r(0.60 + noise()) for _ in range(10)]          # partial turn
    ratios += ramp(0.6, 0.5, 4) + [_r(0.5 + noise()) for _ in range(6)]
    ratios += ramp(0.5, 0.28, 8) + [_r(0.28 + noise()) for _ in range(8)] + ramp(0.28, 0.5, 8)       # right turn
    ratios += [None, None, 0.7, 0.7]
    return ratios


def case_lists() -> Dict[str, List[Tuple[str, dict]]]:
    c: Dict[str, List[Tuple[str, dict]]] = {}

    c["haversine"] = [(n, {"lat1": a, "lon1": b, "lat2": d, "lon2": e}) for n, a, b, d, e in [
        ("same point", 30.0, 31.2, 30.0, 31.2), ("one degree of latitude", 0.0, 0.0, 1.0, 0.0),
        ("one degree of longitude at the equator", 0.0, 0.0, 0.0, 1.0), ("Cairo to Alexandria", 30.0444, 31.2357, 31.2001, 29.9187),
        ("100 m north", 30.0, 31.2, north(100.0), 31.2), ("across the date line", 0.0, 179.5, 0.0, -179.5),
        ("antipodes", 0.0, 0.0, 0.0, 180.0), ("southern hemisphere", -33.8688, 151.2093, -37.8136, 144.9631)]]

    inside = []
    for n, lat, lon, acc, site, mx in [
        ("clearly inside", north(10), 31.2, 5.0, SITE_A, 50.0), ("clearly outside", north(1000), 31.2, 5.0, SITE_A, 50.0),
        ("just inside", north(99), 31.2, 5.0, SITE_A, 50.0), ("just outside", north(101), 31.2, 5.0, SITE_A, 50.0),
        ("poor accuracy", north(10), 31.2, 500.0, SITE_A, 50.0), ("accuracy exactly at the limit", north(10), 31.2, 50.0, SITE_A, 50.0),
        ("accuracy just over the limit", north(10), 31.2, 50.1, SITE_A, 50.0), ("inactive site", 30.0, 31.2, 5.0, SITE_OFF, 50.0),
        ("no accuracy value", north(10), 31.2, None, SITE_A, 50.0), ("zero accuracy", north(10), 31.2, 0.0, SITE_A, 50.0)]:
        inside.append((n, {"lat": lat, "lon": lon, "accuracy_m": acc, "site": site, "max_accuracy_m": mx}))
    c["inside_site"] = inside

    ev = []
    for n, lat, lon, acc, sites in [
        ("inside site A", north(10), 31.2, 5.0, [SITE_A, SITE_B]), ("inside site B", 30.05, 31.3, 5.0, [SITE_A, SITE_B]),
        ("outside both", 30.2, 31.2, 5.0, [SITE_A, SITE_B]), ("weak gps", north(10), 31.2, 500.0, [SITE_A]),
        ("no fix", None, None, None, [SITE_A]), ("invalid latitude", 999.0, 31.2, 5.0, [SITE_A]),
        ("no active sites", 30.0, 31.2, 5.0, [SITE_OFF]), ("no sites at all", 30.0, 31.2, 5.0, [])]:
        ev.append((n, {"lat": lat, "lon": lon, "accuracy_m": acc, "sites": sites, "max_accuracy_m": 50.0}))
    c["evaluate_location"] = ev

    c["eye_aspect_ratio"] = [
        ("open eye (EAR 0.3)", {"points": [[0, 0], [3, -1.5], [7, -1.5], [10, 0], [7, 1.5], [3, 1.5]]}),
        ("closed eye", {"points": [[0, 0], [3, 0], [7, 0], [10, 0], [7, 0], [3, 0]]}),
        ("half open", {"points": [[0, 0], [3, -0.75], [7, -0.75], [10, 0], [7, 0.75], [3, 0.75]]}),
        ("scaled x7.5 (same EAR)", {"points": [[0, 0], [22.5, -11.25], [52.5, -11.25], [75, 0], [52.5, 11.25], [22.5, 11.25]]}),
        ("tilted eye", {"points": [[0, 0], [2, -2], [6, -2.5], [10, -1], [8, 1], [4, 1.5]]})]

    OPEN, CLOSED = 0.30, 0.08
    c["blink_detector"] = [
        ("always open", {"ears": [OPEN] * 40}),
        ("one clean blink", {"ears": [OPEN] * 20 + [CLOSED] * 5 + [OPEN] * 20}),
        ("one-frame dip is noise", {"ears": [OPEN] * 10 + [CLOSED] + [OPEN] * 10}),
        ("two blinks", {"ears": [OPEN] * 10 + [CLOSED] * 4 + [OPEN] * 15 + [CLOSED] * 4 + [OPEN] * 10}),
        ("eyes held shut", {"ears": [OPEN] * 10 + [CLOSED] * 60 + [OPEN] * 10}),
        ("hysteresis band", {"ears": [OPEN] * 10 + [0.10, 0.10, 0.22, 0.22, 0.10] + [OPEN] * 10}),
        ("missing values", {"ears": [OPEN] * 10 + [None] * 6 + [OPEN] * 10}),
        ("closed then lost then open", {"ears": [OPEN] * 10 + [CLOSED] * 3 + [None] + [OPEN] * 10}),
        ("refractory period", {"ears": [OPEN] * 10 + [CLOSED] * 3 + [OPEN] + [CLOSED] * 3 + [OPEN] * 10}),
        ("random sequence 1", {"ears": random_ear_sequence(1)}),
        ("random sequence 2 (with a missing gap)", {"ears": random_ear_sequence(2, none_gap=6)}),
        ("random sequence 3 (with a long closure)", {"ears": random_ear_sequence(3, long_closure=40)}),
        ("random sequence 4", {"ears": random_ear_sequence(4, blinks=8, dips=6)})]

    c["yaw_ratio"] = [(n, {"nose_x": a, "right_cheek_x": b, "left_cheek_x": d, "mirror": m}) for n, a, b, d, m in [
        ("straight", 300.0, 200.0, 400.0, False), ("turned to the person's left", 372.0, 200.0, 400.0, False),
        ("turned to the person's right", 228.0, 200.0, 400.0, False), ("mirrored input", 372.0, 200.0, 400.0, True),
        ("edge-on face (width 0)", 300.0, 300.0, 300.0, False), ("different size and place", 1050.0, 900.0, 1200.0, False)]]

    c["head_turn_detector"] = [
        ("never moves", {"ratios": [0.5] * 40}),
        ("left turn", {"ratios": [0.5] * 5 + [0.58, 0.66, 0.70, 0.72, 0.72] + [0.5] * 5}),
        ("right turn", {"ratios": [0.5] * 5 + [0.42, 0.34, 0.30, 0.28, 0.28]}),
        ("partial turn", {"ratios": [0.5] * 5 + [0.60] * 20}),
        ("one-frame spike", {"ratios": [0.5] * 5 + [0.8] + [0.5] * 5}),
        ("starts already turned", {"ratios": [0.75] * 30}),
        ("turned first, then straight, then turns", {"ratios": [0.75] * 10 + [0.5] * 5 + [0.75] * 4}),
        ("left then right with no pause", {"ratios": [0.5] * 5 + [0.72] * 10 + [0.28] * 10}),
        ("left then right with a pause", {"ratios": [0.5] * 5 + [0.72] * 4 + [0.5] * 5 + [0.28] * 4}),
        ("missing values", {"ratios": [0.5] * 5 + [0.72, 0.72, None, 0.72, 0.72]}),
        ("scripted sequence", {"ratios": yaw_script(7)})]

    def fx(t, north_m=0.0, acc=6.0, mock=0, east_m=0.0):
        return [t, round(30.0 + north_m / M_PER_DEG, 7), round(31.2 + east_m / (M_PER_DEG * 0.8660254), 7), acc, mock]

    frozen = [fx(i * 2.0) for i in range(10)]
    c["check_movement"] = [
        ("empty", {"fixes": []}), ("one fix", {"fixes": [fx(0)]}),
        ("jump of 1000 m in 1 s", {"fixes": [fx(0), fx(1, 1000)]}), ("fast hop of 900 m in 1 s", {"fixes": [fx(0), fx(1, 900)]}),
        ("60 km in 2 hours is fine", {"fixes": [fx(0), fx(7200, 60000)]}), ("30 m/s is fine", {"fixes": [fx(0), fx(1, 30)]}),
        ("90 m/s is impossible", {"fixes": [fx(0), fx(1, 90)]}),
        ("noise inside the error circles", {"fixes": [fx(0, acc=50), fx(1, 80, acc=50)]}),
        ("same noise with good accuracy", {"fixes": [fx(0, acc=5), fx(1, 80, acc=5)]}),
        ("frozen: 10 identical fixes over 18 s", {"fixes": frozen}), ("not frozen: 9 fixes", {"fixes": frozen[:9]}),
        ("not frozen: 1 m jitter", {"fixes": [fx(i * 2.0, north_m=(1.0 if i % 2 else 0.0)) for i in range(30)]}),
        ("perfect accuracy x5", {"fixes": [fx(i, north_m=i, acc=0.5) for i in range(5)]}),
        ("perfect accuracy x4 (too few)", {"fixes": [fx(i, north_m=i, acc=0.5) for i in range(4)]}),
        ("unsorted input", {"fixes": [fx(2, 50000), fx(0), fx(1)]})]

    c["check_movement_trace_files"] = [(f, {"file": f}) for f in [
        "normal_walk.csv", "jump_50km.csv", "frozen_location.csv", "impossible_speed.csv", "perfect_accuracy.csv",
        "mock_flag.csv", "outside_site.csv", "weak_gps.csv"]]

    NOW = 1_800_000_000.0
    anchor = {"server_time_s": NOW, "device_wall_s": NOW + 4, "monotonic_s": 1000.0}
    c["check_clock"] = [(n, {"device_wall_s": d, "monotonic_s": m, "server_time_s": s, "anchor": a}) for n, d, m, s, a in [
        ("online, matching", NOW, 100.0, NOW, None), ("online, +10 min", NOW + 600, 100.0, NOW, None),
        ("online, -10 min", NOW - 600, 100.0, NOW, None), ("online, exactly at the limit", NOW + 120, 0.0, NOW, None),
        ("online, one second over", NOW + 121, 0.0, NOW, None),
        ("offline, untouched clock", NOW + 304, 1300.0, None, anchor), ("offline, set forward 1 h", NOW + 3904, 1300.0, None, anchor),
        ("offline, set back 2 h", NOW - 6896, 1300.0, None, anchor), ("offline, one day later", NOW + 4 + 86400, 87400.0, None, anchor),
        ("offline, rebooted", NOW + 5000, 50.0, None, anchor), ("nothing to compare", NOW, 100.0, None, None),
        ("server wins over anchor", NOW, 1300.0, NOW, anchor)]]

    grid = []
    for mock, gps, mv, ck, live, match, attempt in itertools.product(
            [False, True], ["inside", "outside", "weak_gps"], [[], ["location_jump"]], [[], ["clock_skew"]],
            [None, True, False], [None, True, False], [1, 3]):
        grid.append(({"mock_location": mock, "gps_status": gps, "movement_flags": mv, "clock_flags": ck,
                      "liveness_passed": live, "match_ok": match, "attempt": attempt}))
    valid = [g for g in grid if "error" not in c_decide(g, CONFIG)]
    c["decide"] = [(f"case {k + 1}", g) for k, g in enumerate(valid)] + [
        ("error: unknown gps status", {"mock_location": False, "gps_status": "somewhere", "movement_flags": [], "clock_flags": [],
                                       "liveness_passed": True, "match_ok": True, "attempt": 1}),
        ("error: attempt 0", {"mock_location": False, "gps_status": "inside", "movement_flags": [], "clock_flags": [],
                              "liveness_passed": True, "match_ok": True, "attempt": 0}),
        ("error: liveness missing", {"mock_location": False, "gps_status": "inside", "movement_flags": [], "clock_flags": [],
                                     "liveness_passed": None, "match_ok": None, "attempt": 1}),
        ("error: match missing", {"mock_location": False, "gps_status": "inside", "movement_flags": [], "clock_flags": [],
                                  "liveness_passed": True, "match_ok": None, "attempt": 1})]

    S, B_, L_, R_ = (0.5, 0.5), None, None, None
    straight, closed_eyes, left, right = (0.30, 0.50), (0.05, 0.50), (0.30, 0.72), (0.30, 0.28)
    seg = lambda *parts: _segments([(n, e, y) for n, (e, y) in parts])
    c["challenge_manager"] = [
        ("blink then left: both done", {"challenges": ["blink", "turn_left"], "frames": seg(
            (5, straight), (4, closed_eyes), (6, straight), (5, straight), (6, left), (5, straight))}),
        ("right then blink: both done", {"challenges": ["turn_right", "blink"], "frames": seg(
            (5, straight), (6, right), (5, straight), (4, closed_eyes), (6, straight))}),
        ("left then right: both done", {"challenges": ["turn_left", "turn_right"], "frames": seg(
            (5, straight), (6, left), (6, straight), (6, right), (4, straight))}),
        ("timeout on the first challenge", {"challenges": ["turn_left", "blink"], "frames": seg((200, straight))}),
        ("first done, timeout on the second", {"challenges": ["blink", "turn_right"], "frames": seg(
            (5, straight), (4, closed_eyes), (6, straight), (200, straight))}),
        ("wrong direction is ignored by default", {"challenges": ["turn_left"], "frames": seg(
            (5, straight), (6, right), (5, straight), (6, left))}),
        ("wrong direction fails in strict mode", {"challenges": ["turn_left"], "config_overrides": {"fail_on_wrong_direction": True},
                                                  "frames": seg((5, straight), (6, right))}),
        ("action after the deadline does not count", {"challenges": ["blink"], "frames": seg((190, straight), (4, closed_eyes), (6, straight))}),
        ("no measurements at all", {"challenges": ["blink"], "frames": [[round(k * DT, 4), None, None, 0.3] for k in range(200)]})]

    one = [[320.0, 240.0, 200.0]]
    two = one + [[80.0, 120.0, 90.0]]
    c["continuity_tracker"] = [
        ("one steady face", {"frames": [one] * 40}),
        ("slow drift", {"frames": [[[320.0 + i * 3, 240.0 + i, 200.0 + i * 0.5]] for i in range(40)]}),
        ("short loss", {"frames": [one] * 5 + [[]] * 5 + [one] * 5}),
        ("long loss", {"frames": [one] * 5 + [[]] * 20}),
        ("second face for 2 frames", {"frames": [one] * 5 + [two] * 2 + [one] * 5}),
        ("second face for 3 frames", {"frames": [one] * 5 + [two] * 3}),
        ("teleport", {"frames": [one] * 5 + [[[620.0, 240.0, 200.0]]]}),
        ("sudden size change", {"frames": [one] * 5 + [[[320.0, 240.0, 330.0]]]}),
        ("far away after a gap", {"frames": [one] * 5 + [[]] * 2 + [[[1220.0, 240.0, 200.0]]]}),
        ("movement during a short gap is allowed", {"frames": [one] * 5 + [[]] * 5 + [[[470.0, 240.0, 200.0]]]})]
    return c


# ======================================================================
def build(cfg: Config = CONFIG) -> dict:
    out: dict = {"generated_by": "ai/liveness/make_golden_vectors.py",
                 "note": ("Feed each 'input' to your port and compare with 'expected'. 'config' holds every threshold "
                          "used. Floats are rounded in the expected values; compare numbers with a small tolerance."),
                 "config": asdict(cfg)}
    for section, cases in case_lists().items():
        fn = COMPUTE[section]
        out[section] = [{"name": name, "input": inp, "expected": fn(inp, cfg)} for name, inp in cases]
    return out


def verify(vectors: dict) -> List[str]:
    """Recompute every vector with the stored config; return a list of mismatches (empty = all good)."""
    cfg = Config(**vectors["config"])
    problems = []
    for section, fn in COMPUTE.items():
        for case in vectors[section]:
            got = fn(case["input"], cfg)
            if got != case["expected"]:
                problems.append(f"{section} / {case['name']}: expected {case['expected']} got {got}")
    return problems


def dumps(vectors: dict) -> str:
    """JSON with one case per line (easy to read and to diff)."""
    lines = ["{"]
    keys = list(vectors)
    for n, key in enumerate(keys):
        comma = "," if n < len(keys) - 1 else ""
        value = vectors[key]
        if isinstance(value, list):
            lines.append(f'"{key}": [')
            lines.extend(json.dumps(v, ensure_ascii=False) + ("," if k < len(value) - 1 else "") for k, v in enumerate(value))
            lines.append(f"]{comma}")
        else:
            lines.append(f'"{key}": {json.dumps(value, ensure_ascii=False)}{comma}')
    lines.append("}")
    return "\n".join(lines) + "\n"


def main() -> None:
    vectors = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(dumps(vectors), encoding="utf-8")
    total = sum(len(v) for v in vectors.values() if isinstance(v, list))
    print(f"Wrote {total} vectors in {len(COMPUTE)} sections to {OUT}")


if __name__ == "__main__":
    main()
