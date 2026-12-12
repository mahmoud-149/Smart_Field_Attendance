"""Tests for decision.py (task B6): every branch of the decision logic."""
import pytest

from ai.liveness.config import with_overrides
from ai.liveness.decision import (ALLOW, BLOCK, FALLBACK, RETRY, CheckResults, decide, pre_screen)
from ai.liveness.geofence import INSIDE, OUTSIDE, WEAK_GPS


def results(**kw):
    base = dict(mock_location=False, gps_status=INSIDE, liveness_passed=True, match_ok=True, attempt=1)
    base.update(kw)
    return CheckResults(**base)


# ---------------- allow ----------------
def test_everything_passes_allows_with_no_flags():
    d = decide(results())
    assert d.action == ALLOW and d.reasons == () and d.flags == ()


# ---------------- mock flag ----------------
def test_mock_location_blocks_and_flags():
    d = decide(results(mock_location=True))
    assert d.action == BLOCK and "mock_location" in d.reasons and "mock_location" in d.flags


def test_mock_location_blocks_even_on_the_last_attempt_and_never_retries():
    assert decide(results(mock_location=True, attempt=1)).action == BLOCK
    assert decide(results(mock_location=True, attempt=3)).action == BLOCK


# ---------------- outside ----------------
def test_outside_blocks_without_flags():
    d = decide(results(gps_status=OUTSIDE))
    assert d.action == BLOCK and d.reasons == ("outside_geofence",) and d.flags == ()


def test_outside_beats_weak_liveness_results():
    assert decide(results(gps_status=OUTSIDE, liveness_passed=False)).action == BLOCK


# ---------------- weak GPS ----------------
def test_weak_gps_retries_while_attempts_remain():
    d = decide(results(gps_status=WEAK_GPS, liveness_passed=None, match_ok=None, attempt=1))
    assert d.action == RETRY and d.reasons == ("weak_gps",) and d.flags == ()


def test_weak_gps_at_the_retry_limit_falls_back_and_flags():
    d = decide(results(gps_status=WEAK_GPS, liveness_passed=None, match_ok=None, attempt=3))
    assert d.action == FALLBACK and "retry_limit_reached" in d.reasons and "weak_gps" in d.flags


# ---------------- liveness failed ----------------
def test_liveness_failed_retries_and_is_flagged_every_time():
    d = decide(results(liveness_passed=False, match_ok=None, attempt=1))
    assert d.action == RETRY and "liveness_failed" in d.reasons and "liveness_failed" in d.flags


def test_liveness_failed_at_the_limit_falls_back():
    d = decide(results(liveness_passed=False, match_ok=None, attempt=3))
    assert d.action == FALLBACK and "retry_limit_reached" in d.reasons and "liveness_failed" in d.flags


# ---------------- match failed ----------------
def test_match_failed_retries_without_a_flag():
    d = decide(results(match_ok=False, attempt=2))
    assert d.action == RETRY and d.reasons == ("face_mismatch",) and d.flags == ()


def test_match_failed_at_the_limit_falls_back_and_flags_mismatch():
    d = decide(results(match_ok=False, attempt=3))
    assert d.action == FALLBACK and "retry_limit_reached" in d.reasons and "face_mismatch" in d.flags


# ---------------- retry limit is configurable ----------------
def test_retry_limit_reached_uses_the_config():
    cfg = with_overrides(max_attempts=1)
    assert decide(results(match_ok=False, attempt=1), cfg).action == FALLBACK
    cfg5 = with_overrides(max_attempts=5)
    assert decide(results(match_ok=False, attempt=4), cfg5).action == RETRY
    assert decide(results(match_ok=False, attempt=5), cfg5).action == FALLBACK


# ---------------- GPS-movement and clock anomalies ----------------
def test_movement_flags_send_to_manual_review():
    d = decide(results(movement_flags=("location_jump",)))
    assert d.action == FALLBACK and "suspicious_movement" in d.reasons and "location_jump" in d.flags


def test_clock_flags_send_to_manual_review():
    d = decide(results(clock_flags=("clock_skew",)))
    assert d.action == FALLBACK and "clock_tampering" in d.reasons and "clock_skew" in d.flags


def test_mock_plus_movement_blocks_and_keeps_both_flags():
    d = decide(results(mock_location=True, movement_flags=("frozen_location",)))
    assert d.action == BLOCK and set(d.flags) == {"mock_location", "frozen_location"}


# ---------------- pre_screen (stage 1, before the challenges) ----------------
def test_pre_screen_returns_none_when_location_is_fine():
    assert pre_screen(results(liveness_passed=None, match_ok=None)) is None


def test_pre_screen_stops_outside_without_asking_for_liveness():
    assert pre_screen(results(gps_status=OUTSIDE, liveness_passed=None, match_ok=None)).action == BLOCK


def test_pre_screen_stops_on_mock():
    assert pre_screen(results(mock_location=True, liveness_passed=None, match_ok=None)).action == BLOCK


# ---------------- bad input is loud, never "allow" ----------------
def test_unknown_gps_status_is_an_error():
    with pytest.raises(ValueError):
        decide(results(gps_status="somewhere"))


def test_missing_liveness_result_is_an_error_not_an_allow():
    with pytest.raises(ValueError):
        decide(results(liveness_passed=None, match_ok=None))


def test_missing_match_result_is_an_error_not_an_allow():
    with pytest.raises(ValueError):
        decide(results(liveness_passed=True, match_ok=None))


def test_attempt_must_be_positive():
    with pytest.raises(ValueError):
        decide(results(attempt=0))


def test_allow_never_carries_flags():
    for attempt in (1, 2, 3):
        assert decide(results(attempt=attempt)).flags == ()
