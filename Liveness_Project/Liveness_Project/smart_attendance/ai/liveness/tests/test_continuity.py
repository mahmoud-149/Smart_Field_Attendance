"""Tests for continuity.py (task B13): one face, steady position and size, identity hook."""
import numpy as np
import pytest

from ai.liveness.config import with_overrides
from ai.liveness.continuity import ContinuityTracker
from ai.liveness.synthetic import make_face


def feed(tracker, frames):
    """frames: a list of face-lists. Returns the final status."""
    status = None
    for faces in frames:
        status = tracker.update(faces)
    return status


ONE = [make_face()]


def test_one_steady_face_is_fine():
    s = feed(ContinuityTracker(), [ONE] * 60)
    assert s.ok and s.face is not None and s.face_count == 1


def test_a_face_that_moves_a_little_each_frame_is_fine():
    frames = [[make_face(cx=320 + i * 3, cy=240 + i, width=200 + i * 0.5)] for i in range(40)]
    assert feed(ContinuityTracker(), frames).ok


def test_short_face_loss_is_tolerated():
    s = feed(ContinuityTracker(), [ONE] * 5 + [[]] * 5 + [ONE] * 5)
    assert s.ok and s.face is not None


def test_long_face_loss_fails():
    s = feed(ContinuityTracker(), [ONE] * 5 + [[]] * 20)
    assert not s.ok and s.failure_reason == "face_lost"


def test_face_loss_limit_comes_from_the_config():
    t = ContinuityTracker(with_overrides(max_face_lost_frames=2))
    assert feed(t, [ONE] + [[]] * 3).failure_reason == "face_lost"


def test_a_second_face_for_a_moment_is_tolerated():
    two = [make_face(), make_face(cx=80, cy=100, width=90)]
    assert feed(ContinuityTracker(), [ONE] * 5 + [two] * 2 + [ONE] * 5).ok


def test_a_second_face_that_stays_fails():
    two = [make_face(), make_face(cx=80, cy=100, width=90)]
    s = feed(ContinuityTracker(), [ONE] * 5 + [two] * 3)
    assert not s.ok and s.failure_reason == "multiple_faces"


def test_second_face_flicker_that_is_not_consecutive_is_tolerated():
    two = [make_face(), make_face(cx=80, cy=100, width=90)]
    assert feed(ContinuityTracker(), ([two] * 2 + [ONE]) * 5).ok


def test_face_that_teleports_fails():
    s = feed(ContinuityTracker(), [ONE] * 5 + [[make_face(cx=320 + 300)]])
    assert not s.ok and s.failure_reason == "face_jump"


def test_face_whose_size_changes_suddenly_fails():
    s = feed(ContinuityTracker(), [ONE] * 5 + [[make_face(width=330)]])
    assert not s.ok and s.failure_reason == "face_size_jump"


def test_another_face_after_a_gap_far_from_the_old_one_fails():
    s = feed(ContinuityTracker(), [ONE] * 5 + [[]] * 2 + [[make_face(cx=320 + 900, width=200)]])
    assert not s.ok and s.failure_reason == "face_jump"


def test_normal_movement_during_a_short_gap_is_allowed():
    # the face is missing for 5 frames and re-appears a bit to the side (allowed movement grows with the gap)
    s = feed(ContinuityTracker(), [ONE] * 5 + [[]] * 5 + [[make_face(cx=320 + 150)]])
    assert s.ok


def test_failure_is_sticky():
    t = ContinuityTracker()
    feed(t, [ONE] * 3 + [[make_face(cx=900)]])
    assert not t.update(ONE).ok


def test_reset_clears_a_failure():
    t = ContinuityTracker()
    feed(t, [ONE] * 3 + [[make_face(cx=900)]])
    t.reset()
    assert t.update(ONE).ok


# ---------------- the identity hook for Person A's code ----------------
def make_hook(embeddings, similarity):
    """embed_fn returns the next embedding of the list each call."""
    it = iter(embeddings)
    return (lambda frame: next(it)), (lambda a, b: similarity(a, b))


def cosine(a, b):
    a, b = np.asarray(a), np.asarray(b)
    return float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b)))


def test_hook_not_connected_reports_not_checked():
    t = ContinuityTracker()
    assert not t.hook_connected
    assert t.capture_reference(object()) is False
    assert t.check_identity(object()).checked is False


def test_same_person_at_start_and_end_passes():
    embed, sim = make_hook([[1.0, 0.0], [0.99, 0.05]], cosine)
    t = ContinuityTracker(embed_fn=embed, similarity_fn=sim)
    assert t.capture_reference("frame-start")
    check = t.check_identity("frame-end")
    assert check.checked and check.same and check.score > 0.9


def test_different_person_at_the_end_is_detected():
    embed, sim = make_hook([[1.0, 0.0], [0.0, 1.0]], cosine)
    t = ContinuityTracker(embed_fn=embed, similarity_fn=sim)
    t.capture_reference("a")
    check = t.check_identity("b")
    assert check.checked and check.same is False


def test_no_embedding_available_is_reported_as_not_checked():
    t = ContinuityTracker(embed_fn=lambda f: None, similarity_fn=cosine)
    assert t.capture_reference("a") is False
    assert t.check_identity("b").checked is False


def test_identity_threshold_comes_from_the_config():
    embed, sim = make_hook([[1.0, 0.0], [0.6, 0.8]], cosine)      # cosine = 0.6
    t = ContinuityTracker(with_overrides(identity_min_similarity=0.7), embed, sim)
    t.capture_reference("a")
    assert t.check_identity("b").same is False
