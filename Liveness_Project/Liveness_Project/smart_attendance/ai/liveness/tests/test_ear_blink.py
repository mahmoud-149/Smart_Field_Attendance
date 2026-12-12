"""Tests for ear.py (B8) and blink.py (B9)."""
import numpy as np
import pytest

from ai.liveness.blink import BlinkDetector
from ai.liveness.config import with_overrides
from ai.liveness.ear import eye_aspect_ratio, face_ear, suggest_threshold
from ai.liveness.synthetic import OPEN_EAR, make_face

OPEN, CLOSED = 0.30, 0.08


def run(detector, values):
    """Feed values; return the list of frame indexes where a blink completed."""
    return [i for i, v in enumerate(values) if detector.update(v)]


# ---------------- EAR maths ----------------
def test_ear_of_a_known_shape():
    # width 10, both vertical openings 3 -> EAR = (3 + 3) / (2 * 10) = 0.3
    pts = np.array([[0, 0], [3, -1.5], [7, -1.5], [10, 0], [7, 1.5], [3, 1.5]], dtype=float)
    assert eye_aspect_ratio(pts) == pytest.approx(0.3)


def test_ear_of_a_closed_eye_is_zero():
    pts = np.array([[0, 0], [3, 0], [7, 0], [10, 0], [7, 0], [3, 0]], dtype=float)
    assert eye_aspect_ratio(pts) == pytest.approx(0.0)


def test_ear_does_not_change_with_scale():
    pts = np.array([[0, 0], [3, -1.5], [7, -1.5], [10, 0], [7, 1.5], [3, 1.5]], dtype=float)
    assert eye_aspect_ratio(pts * 7.5) == pytest.approx(eye_aspect_ratio(pts))


def test_ear_rejects_wrong_shape_and_degenerate_eye():
    with pytest.raises(ValueError):
        eye_aspect_ratio(np.zeros((5, 2)))
    with pytest.raises(ValueError):
        eye_aspect_ratio(np.zeros((6, 2)))


def test_face_ear_on_synthetic_faces():
    right, left, avg = face_ear(make_face(eye_open=1.0).points_px)
    assert right == pytest.approx(OPEN_EAR) and left == pytest.approx(OPEN_EAR) and avg == pytest.approx(OPEN_EAR)
    assert face_ear(make_face(eye_open=0.0).points_px)[2] == pytest.approx(0.0)
    assert face_ear(make_face(eye_open=0.5).points_px)[2] == pytest.approx(0.15)


def test_face_ear_is_the_same_for_a_bigger_face():
    small = face_ear(make_face(width=100).points_px)[2]
    big = face_ear(make_face(width=400).points_px)[2]
    assert small == pytest.approx(big)


# ---------------- blink detector ----------------
def test_eyes_always_open_no_blink():
    d = BlinkDetector()
    assert run(d, [OPEN] * 50) == [] and d.blink_count == 0


def test_one_clean_blink_is_counted_once_on_the_reopen_frame():
    d = BlinkDetector()
    seq = [OPEN] * 20 + [CLOSED] * 5 + [OPEN] * 20
    assert run(d, seq) == [25] and d.blink_count == 1


def test_a_one_frame_dip_is_noise_not_a_blink():
    d = BlinkDetector()
    assert run(d, [OPEN] * 10 + [CLOSED] + [OPEN] * 10) == []


def test_two_blinks_far_apart_are_two_blinks():
    d = BlinkDetector()
    seq = [OPEN] * 10 + [CLOSED] * 4 + [OPEN] * 15 + [CLOSED] * 4 + [OPEN] * 10
    assert len(run(d, seq)) == 2 and d.blink_count == 2


def test_eyes_held_shut_too_long_is_not_a_blink():
    d = BlinkDetector()
    assert run(d, [OPEN] * 10 + [CLOSED] * 60 + [OPEN] * 10) == []


def test_eyes_closed_and_never_reopened_is_not_a_blink():
    d = BlinkDetector()
    assert run(d, [OPEN] * 10 + [CLOSED] * 10) == []


def test_hysteresis_stops_a_flickering_eye_from_making_many_blinks():
    # EAR hovers around the threshold: 2 frames just below, 1 frame just above, repeated.
    flicker = [0.20, 0.20, 0.215] * 6
    seq = [OPEN] * 10 + flicker + [OPEN] * 10
    no_hysteresis = with_overrides(ear_reopen_margin=0.0, blink_refractory_frames=0)
    assert len(run(BlinkDetector(no_hysteresis), seq)) >= 3                       # without it: a blink per flicker
    assert len(run(BlinkDetector(with_overrides(blink_refractory_frames=0)), seq)) <= 1   # with it: at most one


def test_hysteresis_a_partial_recovery_does_not_end_the_blink_early():
    d = BlinkDetector()   # threshold 0.21, margin 0.02 -> must rise above 0.23 to count as open
    seq = [OPEN] * 10 + [0.10, 0.10, 0.22, 0.22, 0.10] + [OPEN] * 10     # 0.22 is inside the hysteresis band
    assert run(d, seq) == [15] and d.blink_count == 1                    # ONE blink, not two


def test_missing_measurements_never_create_a_blink():
    d = BlinkDetector()
    assert run(d, [OPEN] * 10 + [None] * 6 + [OPEN] * 10) == []
    d2 = BlinkDetector()
    assert run(d2, [OPEN] * 10 + [CLOSED] * 3 + [None] + [OPEN] * 10) == []
    d3 = BlinkDetector()
    assert run(d3, [OPEN, float("nan"), float("nan"), OPEN]) == []


def test_refractory_period_blocks_an_immediate_second_closure():
    # a blink, one open frame, then another 3-frame closure right away, then calm
    seq = [OPEN] * 10 + [CLOSED] * 3 + [OPEN] + [CLOSED] * 3 + [OPEN] * 10
    assert len(run(BlinkDetector(with_overrides(blink_refractory_frames=3)), seq)) == 1
    assert len(run(BlinkDetector(with_overrides(blink_refractory_frames=0)), seq)) == 2


def test_max_closed_frames_boundary():
    cfg = with_overrides(blink_max_closed_frames=10)
    assert len(run(BlinkDetector(cfg), [OPEN] * 5 + [CLOSED] * 10 + [OPEN] * 5)) == 1     # exactly 10: counts
    assert run(BlinkDetector(cfg), [OPEN] * 5 + [CLOSED] * 11 + [OPEN] * 5) == []        # 11: too long


def test_min_and_max_closed_frames_come_from_the_config():
    cfg = with_overrides(blink_min_closed_frames=4)
    d = BlinkDetector(cfg)
    assert run(d, [OPEN] * 5 + [CLOSED] * 3 + [OPEN] * 5) == []          # 3 frames < 4
    d2 = BlinkDetector(cfg)
    assert len(run(d2, [OPEN] * 5 + [CLOSED] * 4 + [OPEN] * 5)) == 1


def test_reset_clears_the_counter():
    d = BlinkDetector()
    run(d, [OPEN] * 5 + [CLOSED] * 4 + [OPEN] * 5)
    d.reset()
    assert d.blink_count == 0


def test_blink_on_synthetic_face_stream():
    d = BlinkDetector()
    openness = [1.0] * 15 + [0.0] * 5 + [1.0] * 15
    events = run(d, [face_ear(make_face(eye_open=o).points_px)[2] for o in openness])
    assert len(events) == 1


# ---------------- threshold suggestion (B8) ----------------
def synthetic_recording(blinks=10, seconds=20, fps=30, seed=1):
    rng = np.random.default_rng(seed)
    n = seconds * fps
    ear = 0.30 + rng.normal(0, 0.008, n)
    for k in range(blinks):
        start = int((k + 0.5) * n / blinks)
        ear[start:start + 5] = 0.07 + rng.normal(0, 0.01, 5)
    return list(ear)


def test_suggested_threshold_lies_between_open_and_closed():
    s = suggest_threshold(synthetic_recording())
    assert s.ok and 0.10 <= s.threshold <= 0.28
    assert s.closed_level < s.threshold < s.open_level


def test_suggested_threshold_finds_all_the_blinks():
    rec = synthetic_recording(blinks=10)
    s = suggest_threshold(rec)
    d = BlinkDetector(with_overrides(ear_threshold=s.threshold))
    assert len(run(d, rec)) == 10


def test_no_blinks_in_the_recording_gives_no_suggestion():
    rng = np.random.default_rng(3)
    s = suggest_threshold(list(0.30 + rng.normal(0, 0.008, 600)))
    assert not s.ok and s.threshold is None


def test_too_few_frames_gives_no_suggestion():
    assert not suggest_threshold([0.3] * 10).ok


def test_suggestion_ignores_missing_frames():
    rec = synthetic_recording()
    s = suggest_threshold(rec[:100] + [None] * 50 + rec[100:])
    assert s.ok
