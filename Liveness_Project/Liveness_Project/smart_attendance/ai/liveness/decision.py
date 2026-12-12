"""
decision.py  --  task B6   ("the judge")
========================================
Takes the results of all the checks and returns ONE decision plus flags.

Actions
    allow     every check passed -> record verified attendance
    block     definitely not allowed (mock location, outside the site)
    retry     failed, but the worker may try again (attempts remain)
    fallback  automatic verification cannot finish -> save the record as
              UNVERIFIED and send it to a supervisor for manual review.

NOTE ON "fallback": the task plan names it but does not define it. This is the
working definition used here. Confirm it with your team (see docs/port_spec.md).

Reasons  = why the decision was taken (shown to the worker).
Flags    = evidence an administrator should review on the dashboard
           (FR-A4: mock location and failed liveness must be flagged).

Priority (first match wins):
  1. mock location or outside the site      -> block
  2. GPS-movement or clock tampering flags  -> fallback (manual review)
  3. weak GPS / liveness failed / no match  -> retry, or fallback at the limit
  4. everything passed                      -> allow
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import List, Optional, Tuple

from ai.liveness.config import CONFIG, Config
from ai.liveness.geofence import INSIDE, OUTSIDE, WEAK_GPS

ALLOW, BLOCK, RETRY, FALLBACK = "allow", "block", "retry", "fallback"

# --- reason codes (for the worker) ---
REASON_MOCK = "mock_location"
REASON_OUTSIDE = "outside_geofence"
REASON_WEAK_GPS = "weak_gps"
REASON_MOVEMENT = "suspicious_movement"
REASON_CLOCK = "clock_tampering"
REASON_LIVENESS = "liveness_failed"
REASON_MATCH = "face_mismatch"
REASON_LIMIT = "retry_limit_reached"

# --- flag codes (for the administrator); movement/clock flags come from their checks ---
FLAG_MOCK = "mock_location"
FLAG_LIVENESS = "liveness_failed"
FLAG_WEAK_GPS = "weak_gps"
FLAG_MISMATCH = "face_mismatch"


@dataclass(frozen=True)
class CheckResults:
    """Everything the judge needs. None means "not run yet" (an earlier check
    already ended the attempt, so the worker was not asked to do the later ones)."""
    mock_location: bool                     # the OS mock flag (isMock), an input field
    gps_status: str                         # "inside" | "outside" | "weak_gps"  (geofence.py)
    movement_flags: Tuple[str, ...] = ()    # from check_movement()
    clock_flags: Tuple[str, ...] = ()       # from check_clock()
    liveness_passed: Optional[bool] = None
    match_ok: Optional[bool] = None
    attempt: int = 1                        # which attempt this is (1 = first)


@dataclass(frozen=True)
class Decision:
    action: str
    reasons: Tuple[str, ...] = ()
    flags: Tuple[str, ...] = ()


def _unique(items: List[str]) -> Tuple[str, ...]:
    return tuple(dict.fromkeys(items))  # removes duplicates, keeps order


def _decide(r: CheckResults, cfg: Config, location_only: bool) -> Optional[Decision]:
    if r.attempt < 1:
        raise ValueError("attempt must be >= 1")
    if r.gps_status not in (INSIDE, OUTSIDE, WEAK_GPS):
        raise ValueError(f"unknown gps_status: {r.gps_status!r}")

    limit_reached = r.attempt >= cfg.max_attempts
    reasons: List[str] = []
    flags: List[str] = []

    # ---- evidence from the location / anomaly checks ----
    if r.mock_location:
        reasons.append(REASON_MOCK)
        flags.append(FLAG_MOCK)
    if r.gps_status == OUTSIDE:
        reasons.append(REASON_OUTSIDE)
    if r.movement_flags:
        reasons.append(REASON_MOVEMENT)
        flags.extend(r.movement_flags)
    if r.clock_flags:
        reasons.append(REASON_CLOCK)
        flags.extend(r.clock_flags)
    if r.gps_status == WEAK_GPS:
        reasons.append(REASON_WEAK_GPS)
    # ---- evidence from the face checks (only if they were run) ----
    if r.liveness_passed is False:
        reasons.append(REASON_LIVENESS)
        flags.append(FLAG_LIVENESS)          # FR-A4: every failed liveness attempt is flagged
    if r.match_ok is False:
        reasons.append(REASON_MATCH)

    hard_block = r.mock_location or r.gps_status == OUTSIDE
    anomaly = bool(r.movement_flags or r.clock_flags)
    soft_failure = (r.gps_status == WEAK_GPS or r.liveness_passed is False or r.match_ok is False)

    if hard_block:
        return Decision(BLOCK, _unique(reasons), _unique(flags))
    if anomaly:
        return Decision(FALLBACK, _unique(reasons), _unique(flags))
    if soft_failure:
        if limit_reached:
            reasons.append(REASON_LIMIT)
            if r.gps_status == WEAK_GPS:
                flags.append(FLAG_WEAK_GPS)
            if r.match_ok is False:
                flags.append(FLAG_MISMATCH)
            return Decision(FALLBACK, _unique(reasons), _unique(flags))
        return Decision(RETRY, _unique(reasons), _unique(flags))

    if location_only:
        return None  # location is fine; the caller should now run liveness + face match

    if r.liveness_passed is None:
        raise ValueError("liveness_passed is required when the location checks pass")
    if r.match_ok is None:
        raise ValueError("match_ok is required when liveness passed")
    return Decision(ALLOW)


def pre_screen(results: CheckResults, cfg: Config = CONFIG) -> Optional[Decision]:
    """Stage 1: decide using ONLY the location/anomaly inputs.
    Returns a Decision if the attempt already ends here, or None meaning
    "location is fine, now ask the worker to do the liveness challenges"."""
    return _decide(results, cfg, location_only=True)


def decide(results: CheckResults, cfg: Config = CONFIG) -> Decision:
    """Final decision once every check has been run (or an early one failed)."""
    decision = _decide(results, cfg, location_only=False)
    assert decision is not None
    return decision
