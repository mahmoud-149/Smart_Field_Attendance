"""
trial_runner.py  --  the tool for tasks B11, B17 and B19
=========================================================
Runs the liveness challenges again and again and writes ONE ROW PER ATTEMPT to a
CSV file. Afterwards summarize_trials.py turns the CSV files into the tables
for the report (pass rates, attack table).

 B11  failure notes     --condition safety_glasses / dim_light / far / angle ...
 B17  attack tests      --attack printed_photo | phone_screen | replay_video | person_swap
 B19  volunteer tests   --participant P01 ... P10, --attempts 5

Examples (webcam):
   python ai/liveness/trial_runner.py --participant P01 --condition normal --attempts 5
   python ai/liveness/trial_runner.py --participant ME --attack printed_photo --attempts 10

How to read the result column `passed`:
   attack = none   passed = True is GOOD   (a real person was accepted)
   attack = other  passed = True is BAD    (the attack FOOLED the system)

Between attempts the window waits for SPACE (next attempt) or q (stop).
"""
from __future__ import annotations

import argparse
import csv
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Dict, List, Optional, Sequence

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ai.liveness.config import CONFIG, Config
from ai.liveness.liveness_session import LivenessResult, LivenessSession

FIELDS = ["timestamp_utc", "participant", "condition", "attack", "attempt", "challenges",
          "passed", "failure_reason", "duration_s", "avg_fps", "simulated", "notes"]
ATTACKS = ["none", "printed_photo", "phone_screen", "replay_video", "person_swap", "other"]


def append_row(path: Path, row: Dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    new_file = not path.exists()
    with open(path, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS)
        if new_file:
            writer.writeheader()
        writer.writerow(row)


def make_row(args, attempt: int, result: LivenessResult, fps: float, simulated: bool) -> Dict:
    return {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "participant": args.participant, "condition": args.condition, "attack": args.attack,
        "attempt": attempt, "challenges": "+".join(result.challenges_used),
        "passed": int(result.passed), "failure_reason": result.failure_reason or "",
        "duration_s": round(result.duration_s, 2), "avg_fps": round(fps, 1),
        "simulated": int(simulated), "notes": args.notes,
    }


def run_trials(args, session_runner: Callable[[int], tuple], wait_for_next: Callable[[], bool] = lambda: True
               ) -> List[Dict]:
    """session_runner(attempt) -> (LivenessResult, fps).  wait_for_next() -> False to stop early."""
    rows = []
    for attempt in range(1, args.attempts + 1):
        result, fps = session_runner(attempt)
        row = make_row(args, attempt, result, fps, simulated=bool(args.simulate))
        append_row(Path(args.out), row)
        rows.append(row)
        print(f"attempt {attempt}/{args.attempts}: passed={bool(row['passed'])} "
              f"challenges={row['challenges']} reason={row['failure_reason'] or '-'}")
        if attempt < args.attempts and not wait_for_next():
            break
    return rows


def main(argv: Optional[Sequence[str]] = None) -> List[Dict]:
    p = argparse.ArgumentParser(description="Run repeated liveness attempts and log them to CSV.")
    p.add_argument("--participant", required=True, help="a code, e.g. P01 (no real names in the files)")
    p.add_argument("--condition", default="normal", help="free tag: normal, dim_light, safety_glasses, far, angle ...")
    p.add_argument("--attack", choices=ATTACKS, default="none")
    p.add_argument("--attempts", type=int, default=5)
    p.add_argument("--notes", default="")
    p.add_argument("--out", default="trials/trials.csv")
    p.add_argument("--camera", type=int, default=0)
    p.add_argument("--max-seconds", type=float, default=30.0)
    p.add_argument("--simulate", choices=["good", "static_photo", "wrong_direction", "two_faces", "swap", "face_lost"],
                   help="dry run without a camera (results are marked simulated=1 and are NOT evidence)")
    args = p.parse_args(argv)
    cfg = CONFIG

    if args.simulate:
        from ai.liveness.camera_loop import run_simulated
        from ai.liveness.synthetic import SimulatedUser

        def runner(attempt: int):
            session = LivenessSession(cfg, rng=random.Random(attempt))
            return run_simulated(session, SimulatedUser(args.simulate, seed=attempt)), 30.0
        return run_trials(args, runner)

    import cv2
    from ai.liveness.camera_loop import close_pipeline, open_pipeline, put_text, run_live
    provider, capture = open_pipeline(args.camera)

    def runner(attempt: int):
        return run_live(LivenessSession(cfg), provider, capture, show=True, max_seconds=args.max_seconds)

    def wait_for_next() -> bool:
        ok, frame = capture.read()
        while ok:
            display = cv2.flip(frame, 1)
            put_text(display, "SPACE = next attempt     q = stop", (20, 40), (0, 220, 255), 0.8, 2)
            cv2.imshow("Liveness check", display)
            key = cv2.waitKey(30) & 0xFF
            if key == ord(" "):
                return True
            if key in (27, ord("q")):
                return False
            ok, frame = capture.read()
        return False

    try:
        return run_trials(args, runner, wait_for_next)
    finally:
        close_pipeline(provider, capture)


if __name__ == "__main__":
    main()
