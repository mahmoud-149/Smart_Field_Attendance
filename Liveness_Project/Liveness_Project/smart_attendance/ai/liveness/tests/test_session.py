"""Tests for liveness_session.py: continuity + challenges working together, driven by a SimulatedUser.
(Simulations only prove the code reacts as designed. They are NOT attack-test evidence.)"""
import random

import numpy as np
import pytest

from ai.liveness.camera_loop import run_simulated
from ai.liveness.config import with_overrides
from ai.liveness.liveness_session import LivenessSession
from ai.liveness.synthetic import SimulatedUser


def run_behavior(behavior, seed=0, cfg=None, **session_kw):
    kwargs = {} if cfg is None else {"cfg": cfg}
    session = LivenessSession(rng=random.Random(seed), **kwargs, **session_kw)
    return run_simulated(session, SimulatedUser(behavior, seed=seed))


# ---------------- a cooperative user ----------------
@pytest.mark.parametrize("seed", range(12))
def test_a_cooperative_user_passes_whatever_challenges_are_drawn(seed):
    r = run_behavior("good", seed)
    assert r.passed, f"seed {seed}: {r.failure_reason}"
    assert len(r.challenges_used) == 2 and r.best_frame is not None and r.failure_reason is None


def test_all_six_challenge_orders_are_exercised_and_pass():
    orders = set()
    for seed in range(60):
        r = run_behavior("good", seed)
        assert r.passed
        orders.add(tuple(r.challenges_used))
    assert len(orders) == 6


def test_a_cooperative_user_takes_a_realistic_amount_of_time():
    r = run_behavior("good", 1)
    assert 1.0 < r.duration_s < 8.0


# ---------------- attacks and accidents the design must notice ----------------
@pytest.mark.parametrize("seed", range(6))
def test_a_static_photo_never_passes(seed):
    r = run_behavior("static_photo", seed)
    assert not r.passed and r.failure_reason.startswith("timeout:")


@pytest.mark.parametrize("seed", range(6))
def test_turning_the_wrong_way_fails(seed):
    r = run_behavior("wrong_direction", seed)
    assert not r.passed and r.failure_reason.startswith("timeout:turn_")


@pytest.mark.parametrize("seed", range(6))
def test_turning_the_wrong_way_fails_immediately_in_strict_mode(seed):
    r = run_behavior("wrong_direction", seed, cfg=with_overrides(fail_on_wrong_direction=True))
    assert not r.passed and r.failure_reason in ("wrong_direction:turn_left", "wrong_direction:turn_right")


@pytest.mark.parametrize("seed", range(6))
def test_a_second_face_appearing_fails(seed):
    r = run_behavior("two_faces", seed)
    assert not r.passed and r.failure_reason == "multiple_faces"


@pytest.mark.parametrize("seed", range(6))
def test_a_face_that_jumps_to_another_place_fails(seed):
    r = run_behavior("swap", seed)
    assert not r.passed and r.failure_reason == "face_jump"


@pytest.mark.parametrize("seed", range(6))
def test_a_face_that_disappears_for_too_long_fails(seed):
    r = run_behavior("face_lost", seed)
    assert not r.passed and r.failure_reason == "face_lost"


# ---------------- the identity hook (Person A's embeddings) ----------------
def cosine(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    return float(a @ b / (np.linalg.norm(a) * np.linalg.norm(b)))


def test_same_person_at_start_and_end_passes_with_the_hook_connected():
    r = run_behavior("good", 2, embed_fn=lambda f: [1.0, 0.0, 0.0], similarity_fn=cosine)
    assert r.passed and r.identity.checked and r.identity.same


def test_a_different_person_at_the_end_is_caught_even_though_the_face_never_moved():
    calls = {"n": 0}

    def embed(frame):
        calls["n"] += 1
        return [1.0, 0.0] if calls["n"] == 1 else [0.0, 1.0]       # someone else after the first frame

    r = run_behavior("good", 2, embed_fn=embed, similarity_fn=cosine)
    assert not r.passed and r.failure_reason == "identity_changed" and r.identity.checked


def test_hook_connected_but_no_embedding_available_fails_closed():
    r = run_behavior("good", 2, embed_fn=lambda f: None, similarity_fn=cosine)
    assert not r.passed and r.failure_reason == "identity_unverifiable"


def test_without_the_hook_the_identity_is_reported_as_not_checked():
    r = run_behavior("good", 2)
    assert r.passed and r.identity.checked is False


# ---------------- session behaviour ----------------
def test_abort_ends_the_session_with_the_reason():
    s = LivenessSession(rng=random.Random(1))
    s.start(0.0)
    s.abort(0.5, "user_quit")
    assert s.result is not None and not s.result.passed and s.result.failure_reason == "user_quit"


def test_steps_after_the_end_change_nothing():
    s = LivenessSession(rng=random.Random(1))
    s.start(0.0)
    s.abort(0.5, "user_quit")
    status = s.step(1.0, None, [])
    assert status.done and s.result.failure_reason == "user_quit"


def test_a_session_can_be_started_again():
    s = LivenessSession(rng=random.Random(1))
    s.start(0.0)
    s.abort(0.5, "user_quit")
    s.start(10.0)
    assert s.result is None and not s.status(10.0).done


def test_status_exposes_the_live_measurements_for_the_screen():
    s = LivenessSession(rng=random.Random(1))
    s.start(0.0)
    user = SimulatedUser("good", seed=1)
    status = s.step(0.0, np.zeros((480, 640, 3), np.uint8), user.faces_at(0.0, s.status(0.0).challenge))
    assert status.face_count == 1 and status.ear is not None and 0.4 < status.yaw_ratio < 0.6
