"""Tests for head_turn.py (task B10)."""
import pytest

from ai.liveness.config import with_overrides
from ai.liveness.head_turn import LEFT, RIGHT, HeadTurnDetector, yaw_ratio
from ai.liveness.synthetic import make_face


def run(detector, values):
    return [(i, e) for i, v in enumerate(values) if (e := detector.update(v))]


# ---------------- yaw ratio ----------------
def test_straight_face_has_ratio_about_one_half():
    assert yaw_ratio(make_face(yaw_ratio=0.5).points_px) == pytest.approx(0.5)


def test_turning_to_the_persons_left_raises_the_ratio():
    assert yaw_ratio(make_face(yaw_ratio=0.72).points_px) == pytest.approx(0.72)


def test_turning_to_the_persons_right_lowers_the_ratio():
    assert yaw_ratio(make_face(yaw_ratio=0.28).points_px) == pytest.approx(0.28)


def test_ratio_is_independent_of_face_size_and_position():
    a = yaw_ratio(make_face(cx=100, cy=100, width=80, yaw_ratio=0.65).points_px)
    b = yaw_ratio(make_face(cx=500, cy=300, width=330, yaw_ratio=0.65).points_px)
    assert a == pytest.approx(b)


def test_mirror_flag_flips_left_and_right():
    pts = make_face(yaw_ratio=0.7).points_px
    assert yaw_ratio(pts, mirror=True) == pytest.approx(0.3)


def test_edge_on_face_gives_nan():
    pts = make_face().points_px.copy()
    pts[234] = pts[454]
    assert yaw_ratio(pts) != yaw_ratio(pts)         # NaN is the only value that is not equal to itself


# ---------------- detector ----------------
STRAIGHT = [0.50] * 5


def test_straight_then_left_turn_is_detected_as_left():
    d = HeadTurnDetector()
    assert run(d, STRAIGHT + [0.58, 0.66, 0.70, 0.72, 0.72] + [0.5] * 5) == [(8, LEFT)]


def test_straight_then_right_turn_is_detected_as_right():
    d = HeadTurnDetector()
    assert [e for _, e in run(d, STRAIGHT + [0.42, 0.34, 0.30, 0.28, 0.28])] == [RIGHT]


def test_no_event_when_the_head_does_not_move():
    assert run(HeadTurnDetector(), [0.5] * 60) == []


def test_small_movements_inside_the_neutral_band_are_ignored():
    assert run(HeadTurnDetector(), STRAIGHT + [0.55, 0.45, 0.56, 0.44] * 5) == []


def test_a_partial_turn_below_the_delta_is_not_a_turn():
    assert run(HeadTurnDetector(), STRAIGHT + [0.60] * 20) == []      # 0.60 - 0.5 = 0.10 < 0.15


def test_a_one_frame_spike_is_not_a_turn():
    assert run(HeadTurnDetector(), STRAIGHT + [0.8] + [0.5] * 5) == []


def test_turn_must_last_yaw_hold_frames():
    d = HeadTurnDetector(with_overrides(yaw_hold_frames=4))
    assert run(d, STRAIGHT + [0.70] * 3 + [0.5] * 5) == []
    d2 = HeadTurnDetector(with_overrides(yaw_hold_frames=4))
    assert len(run(d2, STRAIGHT + [0.70] * 4)) == 1


def test_starting_already_turned_does_not_count_until_straight_first():
    d = HeadTurnDetector()
    assert run(d, [0.75] * 30) == []                                    # never looked straight
    assert [e for _, e in run(HeadTurnDetector(), [0.75] * 10 + STRAIGHT + [0.75] * 4)] == [LEFT]


def test_after_an_event_the_person_must_return_to_straight_before_the_next():
    d = HeadTurnDetector()
    events = run(d, STRAIGHT + [0.72] * 10 + [0.28] * 10)               # left, then right WITHOUT passing through straight
    assert [e for _, e in events] == [LEFT]
    events2 = run(HeadTurnDetector(), STRAIGHT + [0.72] * 4 + STRAIGHT + [0.28] * 4)
    assert [e for _, e in events2] == [LEFT, RIGHT]


def test_missing_measurements_reset_the_runs():
    d = HeadTurnDetector()
    assert run(d, STRAIGHT + [0.72, 0.72, None, 0.72, 0.72]) == []
    assert run(HeadTurnDetector(), [0.5, float("nan")] + [0.7] * 5) == []


def test_reset_makes_the_detector_unarmed_again():
    d = HeadTurnDetector()
    run(d, STRAIGHT)
    d.reset()
    assert run(d, [0.72] * 10) == []
