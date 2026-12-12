"""
run_checkin.py  --  task B23 / S6 / S7:  a FULL check-in, from GPS to a saved record
====================================================================================
Order of the steps (same as the activity diagram in the project documentation):

   1. read the GPS trace            -> location (inside / outside / weak GPS), mock flag
   2. movement checks + clock check -> anomaly flags
   3. pre_screen()                  -> if already blocked (outside, mock, anomaly), STOP.
                                       The worker is not asked to do the challenges.
   4. liveness challenges (webcam)  -> passed / failed
   5. face match (Person A)         -> get_embedding + verify   (stubs until day 12)
   6. decide()                      -> allow / block / retry / fallback  (+ flags)
   7. save the record               -> checkin_records.jsonl

Examples (run from the project root folder):

   # real webcam
   python ai/liveness/run_checkin.py --gps-trace ai/liveness/data/gps_traces/normal_walk.csv

   # no webcam: a simulated person who does what is asked
   python ai/liveness/run_checkin.py --gps-trace ai/liveness/data/gps_traces/normal_walk.csv --simulate good

   # other situations to try: --gps-trace .../outside_site.csv, mock_flag.csv, jump_50km.csv ...
   #                          --simulate static_photo | wrong_direction | two_faces | swap | face_lost
   #                          --stub-match false      (the fake face match says "different person")
   #                          --device-clock-offset-s 3600   (device clock set 1 hour wrong)
"""
from __future__ import annotations

import argparse
import json
import random
import sys
import time
import uuid
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Dict, List, Optional, Sequence

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ai.liveness import face_api, stubs
from ai.liveness.clock_checks import ClockAnchor, check_clock
from ai.liveness.config import CONFIG, Config
from ai.liveness.decision import ALLOW, RETRY, CheckResults, decide, pre_screen
from ai.liveness.geofence import Site, evaluate_location
from ai.liveness.liveness_session import LivenessResult, LivenessSession
from ai.liveness.movement_checks import GpsFix, check_movement, has_mock_flag, load_gps_trace
from ai.liveness.records import save_record

DEFAULT_SITES = Path(__file__).resolve().parent / "data" / "demo_sites.json"


@dataclass(frozen=True)
class ClockInputs:
    """What the phone knows about time at the moment of the check-in (seconds)."""
    device_wall_s: float
    monotonic_s: float
    server_time_s: Optional[float] = None      # only when the phone is online
    anchor: Optional[ClockAnchor] = None       # saved at the last sync


def load_sites(path: Path = DEFAULT_SITES) -> List[Site]:
    with open(path, encoding="utf-8") as f:
        return [Site(s["site_id"], s["name"], float(s["lat"]), float(s["lon"]),
                     float(s["radius_m"]), bool(s.get("active", True))) for s in json.load(f)]


def perform_checkin(*, worker_id: str, sites: Sequence[Site], fixes: Sequence[GpsFix],
                    clock_inputs: ClockInputs,
                    liveness_runner: Callable[[int], LivenessResult],
                    enrolled_embedding: Sequence[float],
                    cfg: Config = CONFIG,
                    records_path: Optional[Path] = None,
                    log: Callable[[str], None] = print) -> Dict:
    """Run one complete check-in and return the record (a dict).

    liveness_runner(attempt_number) must run the challenges and return a
    LivenessResult. It is a parameter so the same code works with the real
    webcam, a simulated user, or a test.
    """
    if not fixes:
        raise ValueError("the GPS trace is empty")
    last = max(fixes, key=lambda f: f.t_s)

    location = evaluate_location(last.lat, last.lon, last.accuracy_m, sites, cfg.max_gps_accuracy_m)
    movement = check_movement(fixes, cfg)
    clock = check_clock(clock_inputs.device_wall_s, clock_inputs.monotonic_s,
                        clock_inputs.server_time_s, clock_inputs.anchor, cfg)
    mock = has_mock_flag(fixes)
    log(f"GPS      : {location.status} - {location.reason}")
    log(f"Mock flag: {mock}   Movement flags: {list(movement.flags) or 'none'}   "
        f"Clock flags: {list(clock.flags) or 'none'} (verified={clock.verified})")

    attempt = 0
    liveness: Optional[LivenessResult] = None
    match: Optional[Dict] = None
    while True:
        attempt += 1
        liveness, match = None, None
        base = CheckResults(mock_location=mock, gps_status=location.status,
                            movement_flags=movement.flags, clock_flags=clock.flags, attempt=attempt)
        decision = pre_screen(base, cfg)
        if decision is None:
            log(f"Attempt {attempt}: location is fine -> liveness challenges")
            liveness = liveness_runner(attempt)
            match_ok: Optional[bool] = None
            if liveness.passed:
                embedding = face_api.get_embedding(liveness.best_frame)
                if embedding is None:
                    match_ok = False
                    match = {"score": None, "match": False, "note": "recognition found no face"}
                else:
                    result = face_api.verify(embedding, enrolled_embedding)
                    match_ok = result.match
                    match = {"score": result.score, "match": result.match}
                match["model_version"] = face_api.MODEL_VERSION
            log(f"Attempt {attempt}: liveness passed={liveness.passed}"
                f"{'' if liveness.passed else ' (' + str(liveness.failure_reason) + ')'}"
                f"   face match={match_ok}")
            decision = decide(replace(base, liveness_passed=liveness.passed, match_ok=match_ok), cfg)
        else:
            log(f"Attempt {attempt}: stopped before the challenges ({decision.action})")
        if decision.action != RETRY:
            break
        log(f"Attempt {attempt}: not accepted yet -> retry ({', '.join(decision.reasons)})")

    record = {
        "record_id": uuid.uuid4().hex,
        "worker_id": worker_id,
        "site_id": location.site.site_id if location.site else None,
        "timestamp_utc": datetime.fromtimestamp(clock_inputs.device_wall_s, tz=timezone.utc).isoformat(),
        "decision": decision.action,
        "verified": decision.action == ALLOW,
        "reasons": list(decision.reasons),
        "flags": list(decision.flags),
        "attempts": attempt,
        "gps": {"lat": last.lat, "lon": last.lon, "accuracy_m": last.accuracy_m,
                "is_mock": mock, "fixes_used": len(fixes)},
        "geofence": {"status": location.status, "distance_m": location.distance_m,
                     "reason": location.reason},
        "movement": {"flags": list(movement.flags), "max_speed_mps": movement.max_speed_mps},
        "clock": {"flags": list(clock.flags), "skew_s": clock.skew_s,
                  "verified": clock.verified, "source": clock.source},
        "liveness": None if liveness is None else {
            "passed": liveness.passed, "challenges": liveness.challenges_used,
            "failure_reason": liveness.failure_reason, "duration_s": round(liveness.duration_s, 2),
            "identity_checked": liveness.identity.checked, "identity_score": liveness.identity.score},
        "face_match": match,
        "using_stub_face_api": face_api.USING_STUBS,
    }
    if records_path is not None:
        save_record(records_path, record)
    return record


# ----------------------------------------------------------------------
# command line
# ----------------------------------------------------------------------
def _build_runner(args, cfg: Config):
    """Returns (runner, cleanup). The camera is opened only once, on first use."""
    from ai.liveness.synthetic import SimulatedUser

    # The identity hook (start-vs-end person comparison) needs Person A's REAL model.
    hook = (not face_api.USING_STUBS) or args.identity_hook
    embed_fn = face_api.get_embedding if hook else None
    sim_fn = (lambda a, b: face_api.verify(a, b).score) if hook else None
    state = {}

    def runner(attempt: int) -> LivenessResult:
        rng = random.Random(args.seed + attempt) if args.seed is not None else None
        session = LivenessSession(cfg, rng=rng, embed_fn=embed_fn, similarity_fn=sim_fn)
        if args.simulate:
            from ai.liveness.camera_loop import run_simulated
            return run_simulated(session, SimulatedUser(args.simulate, seed=attempt))
        from ai.liveness.camera_loop import open_pipeline, run_live
        if not state:
            state["provider"], state["capture"] = open_pipeline(args.camera)
        result, _fps = run_live(session, state["provider"], state["capture"],
                                show=not args.no_window, max_seconds=args.max_seconds)
        return result

    def cleanup() -> None:
        if state:
            from ai.liveness.camera_loop import close_pipeline
            close_pipeline(state["provider"], state["capture"])

    return runner, cleanup


def main(argv: Optional[Sequence[str]] = None) -> Dict:
    p = argparse.ArgumentParser(description="Run one full check-in (GPS -> liveness -> face match -> record).")
    p.add_argument("--gps-trace", required=True, help="CSV file (see data/gps_traces/)")
    p.add_argument("--sites", default=str(DEFAULT_SITES), help="JSON file with the worker's sites")
    p.add_argument("--worker-id", default="W001")
    p.add_argument("--simulate", choices=["good", "static_photo", "wrong_direction", "two_faces", "swap", "face_lost"],
                   help="no webcam: use a simulated person")
    p.add_argument("--camera", type=int, default=0)
    p.add_argument("--no-window", action="store_true", help="webcam without a preview window")
    p.add_argument("--max-seconds", type=float, default=60.0, help="time limit for one liveness session")
    p.add_argument("--seed", type=int, default=None, help="fix the random challenges (for repeatable demos)")
    p.add_argument("--out", default="checkin_records.jsonl", help="where the record is appended")
    p.add_argument("--stub-match", choices=["true", "false"], help="force the FAKE face match result")
    p.add_argument("--identity-hook", action="store_true", help="connect the start-vs-end identity check even with stubs")
    p.add_argument("--device-clock-offset-s", type=float, default=0.0, help="simulate a device clock that is wrong by N seconds")
    p.add_argument("--offline", action="store_true", help="simulate no connection: use the saved anchor instead of server time")
    args = p.parse_args(argv)

    if args.stub_match is not None:
        stubs.set_stub_match(args.stub_match == "true")
    cfg = CONFIG
    now, mono = time.time(), time.monotonic()
    if args.offline:     # last sync was 5 minutes ago, when the device clock was still correct
        clock_inputs = ClockInputs(now + args.device_clock_offset_s, mono, None,
                                   ClockAnchor(now - 300, now - 300, mono - 300))
    else:
        clock_inputs = ClockInputs(now + args.device_clock_offset_s, mono, server_time_s=now)

    runner, cleanup = _build_runner(args, cfg)
    try:
        record = perform_checkin(
            worker_id=args.worker_id, sites=load_sites(Path(args.sites)),
            fixes=load_gps_trace(args.gps_trace), clock_inputs=clock_inputs,
            liveness_runner=runner, enrolled_embedding=stubs.get_embedding(None),
            cfg=cfg, records_path=Path(args.out))
    finally:
        cleanup()

    print("\n=========== CHECK-IN RESULT ===========")
    print(f"Decision : {record['decision'].upper()}  (verified attendance: {record['verified']})")
    print(f"Reasons  : {', '.join(record['reasons']) or '-'}")
    print(f"Flags    : {', '.join(record['flags']) or '-'}")
    print(f"Attempts : {record['attempts']}")
    print(f"Record saved to {args.out}")
    if face_api.USING_STUBS:
        print("NOTE: the face match uses Person A's STUBS (fake). Set FACE_API_MODULE for the real one.")
    return record


if __name__ == "__main__":
    main()
