"""
mutation_check.py  --  "do my tests really notice mistakes?"   (optional developer tool, task B20)
==========================================================================================
A test suite that never fails proves nothing. This tool copies the project to a temporary
folder, BREAKS THE CODE ON PURPOSE in one place at a time (for example "mock location no
longer blocks"), runs the tests, and reports whether at least one test failed.

    python ai/liveness/mutation_check.py

KILLED   = a test noticed the bug (good).
SURVIVED = all tests still passed with a bug in the code: the tests are too weak there.
Takes about a minute. If you change the code, some mutations may say "NOT APPLIED"
(the text they look for is gone): that is fine.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# (what we break, file, text to find, replacement)
MUTATIONS = [
    ("geofence: the edge of the circle no longer counts as inside", "geofence.py", "<= site.radius_m", "< site.radius_m"),
    ("geofence: GPS accuracy is not checked", "geofence.py", "    if not gps_accuracy_ok(accuracy_m, max_accuracy_m):\n        return False\n    return haversine", "    return haversine"),
    ("geofence: inactive sites accept people", "geofence.py", "    if not site.active:\n        return False\n", ""),
    ("decision: retry limit off by one", "decision.py", "limit_reached = r.attempt >= cfg.max_attempts", "limit_reached = r.attempt > cfg.max_attempts"),
    ("decision: mock location no longer blocks", "decision.py", "hard_block = r.mock_location or r.gps_status == OUTSIDE", "hard_block = r.gps_status == OUTSIDE"),
    ("decision: movement/clock anomalies ignored", "decision.py", "anomaly = bool(r.movement_flags or r.clock_flags)", "anomaly = False"),
    ("blink: no hysteresis", "blink.py", "if ear < cfg.ear_threshold + cfg.ear_reopen_margin:", "if ear < cfg.ear_threshold:"),
    ("blink: no minimum closed frames", "blink.py", "if cfg.blink_min_closed_frames <= frames <=", "if 0 <= frames <="),
    ("blink: a lost face counts as a closed eye", "blink.py", "        if ear is None or math.isnan(ear):\n            self._is_closed = False\n            self._closed_frames = 0\n            return False", "        if ear is None or math.isnan(ear):\n            ear = 0.0"),
    ("head turn: left and right swapped", "head_turn.py", "                self._left_run = 0\n                return LEFT", "                self._left_run = 0\n                return RIGHT"),
    ("head turn: no need to look straight first", "head_turn.py", "        if not self._armed:\n            return None\n", ""),
    ("head turn: mirror flag ignored", "head_turn.py", "return 1.0 - ratio if mirror else ratio", "return ratio"),
    ("ear: wrong formula", "ear.py", "return float(vertical / (2.0 * horizontal))", "return float(vertical / horizontal)"),
    ("movement: GPS noise floor removed", "movement_checks.py", "excess = dist - (a.accuracy_m + b.accuracy_m)", "excess = dist"),
    ("movement: jump distance boundary", "movement_checks.py", "if dist >= cfg.jump_distance_m:", "if dist > cfg.jump_distance_m:"),
    ("clock: only a clock set FORWARD is detected", "clock_checks.py", "if abs(skew) > cfg.clock_max_skew_s", "if skew > cfg.clock_max_skew_s"),
    ("continuity: a second face is tolerated forever", "continuity.py", "if self._multi >= cfg.multi_face_tolerance_frames:", "if False:"),
    ("continuity: a teleporting face is accepted", "continuity.py", "if displacement > cfg.max_center_jump_ratio * gap:", "if False:"),
    ("challenge: the time limit is never enforced", "challenge.py", "if t > self._deadline:", "if False:"),
    ("challenge: the same challenge can be asked twice", "challenge.py", "self._rng.sample(ALL_CHALLENGES, self.cfg.challenge_count)", "self._rng.choices(ALL_CHALLENGES, k=self.cfg.challenge_count)"),
    ("session: a changed identity is ignored", "liveness_session.py", "            if not identity.same:\n                return self._finish(t, False, \"identity_changed\", identity)\n", ""),
    ("run_checkin: the pre-screen is skipped", "run_checkin.py", "decision = pre_screen(base, cfg)", "decision = None"),
]


def main() -> int:
    survivors = []
    for name, filename, old, new in MUTATIONS:
        work = Path(tempfile.mkdtemp(prefix="mutation_"))
        try:
            shutil.copytree(ROOT, work / "p", ignore=shutil.ignore_patterns(
                "__pycache__", ".pytest_cache", "venv", "trials", "ear_recording", "*.jsonl"))
            target = work / "p" / "ai" / "liveness" / filename
            text = target.read_text()
            if old not in text:
                print(f"NOT APPLIED | {name}")
                continue
            target.write_text(text.replace(old, new, 1))
            run = subprocess.run([sys.executable, "-m", "pytest", "-x", "-q", "-p", "no:cacheprovider"],
                                 cwd=work / "p", capture_output=True, text=True, timeout=600)
            killed = run.returncode != 0
            print(f"{'KILLED  ' if killed else 'SURVIVED'} | {name}")
            if not killed:
                survivors.append(name)
        finally:
            shutil.rmtree(work, ignore_errors=True)
    print(f"\n{len(MUTATIONS) - len(survivors)} of {len(MUTATIONS)} bugs were noticed by the tests.")
    if survivors:
        print("Survivors (tests too weak here):", *survivors, sep="\n  - ")
    return 1 if survivors else 0


if __name__ == "__main__":
    raise SystemExit(main())
