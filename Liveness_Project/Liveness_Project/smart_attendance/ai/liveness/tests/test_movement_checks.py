"""Tests for movement_checks.py (task B14): every bad GPS pattern, plus the generated trace files."""
from pathlib import Path

import pytest

from ai.liveness.config import with_overrides
from ai.liveness.geofence import haversine
from ai.liveness.movement_checks import (FLAG_FROZEN_LOCATION, FLAG_IMPOSSIBLE_SPEED, FLAG_LOCATION_JUMP,
                                         FLAG_PERFECT_ACCURACY, GpsFix, check_movement, has_mock_flag,
                                         load_gps_trace)

TRACES = Path(__file__).resolve().parents[1] / "data" / "gps_traces"
LAT0, LON0 = 30.0, 31.2
M = 1 / 111_195.08          # one metre of latitude, in degrees


def fix(t, north_m=0.0, east_m=0.0, acc=6.0, mock=False):
    return GpsFix(t, LAT0 + north_m * M, LON0 + east_m * M / 0.866, acc, mock)


# ---------------- the generated trace files (they must trigger exactly what they were made for) ----------------
@pytest.mark.parametrize("name,expected", [
    ("normal_walk.csv", ()),
    ("jump_50km.csv", (FLAG_LOCATION_JUMP,)),
    ("frozen_location.csv", (FLAG_FROZEN_LOCATION,)),
    ("impossible_speed.csv", (FLAG_IMPOSSIBLE_SPEED,)),
    ("perfect_accuracy.csv", (FLAG_PERFECT_ACCURACY,)),
    ("mock_flag.csv", ()),
    ("outside_site.csv", ()),
    ("weak_gps.csv", ()),
])
def test_trace_file_triggers_exactly_the_expected_flags(name, expected):
    assert check_movement(load_gps_trace(TRACES / name)).flags == expected


def test_mock_flag_file_has_the_os_mock_flag_set_and_the_others_do_not():
    assert has_mock_flag(load_gps_trace(TRACES / "mock_flag.csv"))
    assert not has_mock_flag(load_gps_trace(TRACES / "normal_walk.csv"))


def test_normal_walk_is_slow_and_ordinary():
    fixes = load_gps_trace(TRACES / "normal_walk.csv")
    result = check_movement(fixes)
    assert not result.suspicious and result.max_speed_mps < 20 and len(fixes) == 60


# ---------------- trivial inputs ----------------
def test_no_fixes_means_no_flags():
    assert check_movement([]).flags == ()


def test_a_single_fix_means_no_flags():
    assert check_movement([fix(0)]).flags == ()


def test_input_order_does_not_matter():
    a = [fix(0), fix(1, 50_000), fix(2, 50_000)]
    assert check_movement(a).flags == check_movement(list(reversed(a))).flags == (FLAG_LOCATION_JUMP,)


# ---------------- jump vs impossible speed ----------------
def test_a_hop_of_exactly_the_jump_distance_at_impossible_speed_is_a_jump():
    a, b = fix(0), fix(1, 1000)
    d = haversine(a.lat, a.lon, b.lat, b.lon)
    assert check_movement([a, b], with_overrides(jump_distance_m=d)).flags == (FLAG_LOCATION_JUMP,)           # exactly on the limit
    assert check_movement([a, b], with_overrides(jump_distance_m=d + 0.001)).flags == (FLAG_IMPOSSIBLE_SPEED,)  # just under it


def test_a_shorter_but_still_impossibly_fast_hop_is_impossible_speed_not_a_jump():
    assert check_movement([fix(0), fix(1, 900)]).flags == (FLAG_IMPOSSIBLE_SPEED,)


def test_a_long_trip_taken_slowly_is_not_suspicious():
    # 60 km in 2 hours = 8 m/s (a car); the app was simply not running in between
    assert check_movement([fix(0), fix(7200, 60_000)]).flags == ()


def test_driving_speed_is_fine_but_a_jet_is_not():
    assert check_movement([fix(0), fix(1, 30)]).flags == ()            # 30 m/s = 108 km/h
    assert check_movement([fix(0), fix(1, 90)]).flags == (FLAG_IMPOSSIBLE_SPEED,)


def test_speed_limit_comes_from_the_config():
    cfg = with_overrides(max_speed_mps=100.0)
    assert check_movement([fix(0), fix(1, 90)], cfg).flags == ()


def test_two_fixes_with_the_same_timestamp_but_far_apart_are_flagged():
    assert check_movement([fix(5), fix(5, 3000)]).flags == (FLAG_LOCATION_JUMP,)


def test_gps_noise_inside_the_error_circles_is_not_counted_as_movement():
    # 80 m apart in 1 s looks like 80 m/s, but both fixes only claim 50 m accuracy: it could be pure noise
    assert check_movement([fix(0, acc=50), fix(1, 80, acc=50)]).flags == ()
    assert check_movement([fix(0, acc=5), fix(1, 80, acc=5)]).flags == (FLAG_IMPOSSIBLE_SPEED,)


def test_max_speed_is_reported():
    r = check_movement([fix(0, acc=1), fix(10, 300, acc=1)])
    assert r.max_speed_mps == pytest.approx(29.8, abs=0.5)


# ---------------- frozen location ----------------
def frozen(n, step_s, jitter_m=0.0, acc=6.0):
    return [fix(i * step_s, north_m=(jitter_m if i % 2 else 0.0), acc=acc) for i in range(n)]


def test_identical_positions_for_long_enough_is_frozen():
    assert check_movement(frozen(10, 2.0)).flags == (FLAG_FROZEN_LOCATION,)


def test_too_few_samples_is_not_frozen():
    assert check_movement(frozen(9, 5.0)).flags == ()


def test_identical_positions_for_a_very_short_time_is_not_frozen():
    assert check_movement(frozen(10, 0.5)).flags == ()


def test_normal_gps_jitter_of_a_metre_is_not_frozen():
    assert check_movement(frozen(30, 2.0, jitter_m=1.0)).flags == ()


def test_a_tiny_jitter_below_the_spread_limit_is_still_frozen():
    assert check_movement(frozen(30, 2.0, jitter_m=0.05)).flags == (FLAG_FROZEN_LOCATION,)


def test_a_frozen_stretch_in_the_middle_of_a_moving_trace_is_found():
    moving = [fix(i, north_m=5.0 * i) for i in range(10)]
    still = [fix(10 + i * 2.0, north_m=50.0) for i in range(12)]
    assert FLAG_FROZEN_LOCATION in check_movement(moving + still).flags


# ---------------- perfect accuracy ----------------
def test_accuracy_always_perfect_is_flagged():
    fixes = [fix(i, north_m=i, acc=0.5) for i in range(5)]
    assert check_movement(fixes).flags == (FLAG_PERFECT_ACCURACY,)


def test_too_few_samples_to_judge_accuracy():
    assert check_movement([fix(i, north_m=i, acc=0.5) for i in range(4)]).flags == ()


def test_one_realistic_accuracy_value_clears_the_flag():
    fixes = [fix(i, north_m=i, acc=0.5) for i in range(8)] + [fix(8, north_m=8, acc=4.0)]
    assert check_movement(fixes).flags == ()


# ---------------- reading files ----------------
def test_loader_accepts_a_file_without_the_mock_column(tmp_path):
    p = tmp_path / "t.csv"
    p.write_text("timestamp_s,latitude,longitude,accuracy_m\n0,30.0,31.2,5\n1,30.0,31.2,6\n")
    fixes = load_gps_trace(p)
    assert len(fixes) == 2 and not has_mock_flag(fixes)


@pytest.mark.parametrize("value,expected", [("1", True), ("true", True), ("True", True), ("0", False), ("", False)])
def test_loader_understands_mock_flag_spellings(tmp_path, value, expected):
    p = tmp_path / "t.csv"
    p.write_text(f"timestamp_s,latitude,longitude,accuracy_m,is_mock\n0,30.0,31.2,5,{value}\n")
    assert load_gps_trace(p)[0].is_mock is expected


def test_one_mocked_fix_among_normal_ones_is_enough():
    assert has_mock_flag([fix(0), fix(1, mock=True), fix(2)])
