"""Tests for challenge.py (task B12): random challenges, timeouts, result object, best frame."""
import random
from itertools import permutations

import numpy as np
import pytest

from ai.liveness.challenge import (ALL_CHALLENGES, BLINK, INSTRUCTIONS, TURN_LEFT, TURN_RIGHT,
                                   ChallengeManager, Measurement)
from ai.liveness.config import with_overrides

DT = 1 / 30
OPEN_M = Measurement(ear=0.30, yaw_ratio=0.5, face_width_ratio=0.3)
CLOSED_M = Measurement(ear=0.05, yaw_ratio=0.5, face_width_ratio=0.3)
LEFT_M = Measurement(ear=0.30, yaw_ratio=0.72, face_width_ratio=0.3)
RIGHT_M = Measurement(ear=0.30, yaw_ratio=0.28, face_width_ratio=0.3)
FRAME = np.zeros((10, 10, 3), dtype=np.uint8)


class Clock:
    """Feeds frames at 30 FPS into a manager and remembers the time."""
    def __init__(self, manager, t0=0.0):
        self.m, self.t = manager, t0

    def feed(self, measurement, n=1, frame=FRAME):
        status = None
        for _ in range(n):
            status = self.m.update(self.t, measurement, frame)
            self.t += DT
        return status

    def do(self, challenge):
        """Perform one challenge correctly."""
        self.feed(OPEN_M, 5)
        if challenge == BLINK:
            self.feed(CLOSED_M, 4), self.feed(OPEN_M, 3)
        else:
            self.feed(LEFT_M if challenge == TURN_LEFT else RIGHT_M, 6)
            self.feed(OPEN_M, 5)


def make(seed=1, **overrides):
    m = ChallengeManager(with_overrides(**overrides), rng=random.Random(seed))
    m.start(0.0)
    return m, Clock(m)


# ---------------- picking challenges ----------------
def test_picks_two_different_challenges_from_the_allowed_set():
    for seed in range(50):
        m, _ = make(seed)
        assert len(m.challenges) == 2 and len(set(m.challenges)) == 2
        assert set(m.challenges) <= set(ALL_CHALLENGES)


def test_every_ordered_pair_can_happen():
    seen = {tuple(make(seed)[0].challenges) for seed in range(400)}
    assert seen == set(permutations(ALL_CHALLENGES, 2))


def test_challenge_count_comes_from_the_config():
    assert len(make(1, challenge_count=3)[0].challenges) == 3


def test_default_random_source_is_the_unpredictable_one():
    m = ChallengeManager()
    assert type(m._rng).__name__ == "SystemRandom"


def test_instruction_text_exists_for_every_challenge():
    assert set(INSTRUCTIONS) == set(ALL_CHALLENGES)


# ---------------- a user who does what is asked ----------------
def test_performing_both_challenges_passes():
    m, clock = make(7)
    for ch in list(m.challenges):
        clock.do(ch)
    r = m.result
    assert r is not None and r.passed and r.failure_reason is None
    assert r.challenges_used == m.challenges and r.best_frame is not None


def test_status_moves_through_the_challenges_then_reports_done():
    m, clock = make(7)
    first, second = m.challenges
    assert m.status(0).challenge == first and m.status(0).index == 0 and not m.status(0).done
    clock.do(first)
    assert m.status(clock.t).challenge == second and m.status(clock.t).index == 1
    clock.do(second)
    s = m.status(clock.t)
    assert s.done and s.passed and s.challenge is None


def test_remaining_time_counts_down():
    m, _ = make(1, challenge_timeout_s=6.0)
    assert m.status(0.0).remaining_s == pytest.approx(6.0)
    assert m.status(2.5).remaining_s == pytest.approx(3.5)
    assert m.status(99).remaining_s == 0.0


# ---------------- failures ----------------
def test_a_person_who_does_nothing_times_out_on_the_first_challenge():
    m, clock = make(3)
    clock.feed(OPEN_M, int(7 / DT))
    r = m.result
    assert r is not None and not r.passed and r.failure_reason == f"timeout:{m.challenges[0]}"


def test_timeout_on_the_second_challenge_reports_the_second_one():
    m, clock = make(3)
    clock.do(m.challenges[0])
    clock.feed(OPEN_M, int(7 / DT))
    assert m.result.failure_reason == f"timeout:{m.challenges[1]}"


def test_each_challenge_has_its_own_fresh_time_limit():
    m, clock = make(3, challenge_timeout_s=6.0)
    clock.feed(OPEN_M, int(5 / DT))            # 5 s of waiting, still inside the first limit
    clock.do(m.challenges[0])
    assert m.result is None                    # the second challenge now has a new 6 s limit
    clock.feed(OPEN_M, int(3 / DT))
    assert m.result is None


def test_an_action_completed_after_the_deadline_does_not_count():
    m, _ = make(1, challenge_timeout_s=2.0)
    m.update(0.0, OPEN_M, FRAME)
    m.update(2.5, CLOSED_M, FRAME)
    assert m.result is not None and not m.result.passed


def _single(challenge, **overrides):
    m = ChallengeManager(with_overrides(challenge_count=1, **overrides), rng=random.Random(0))
    m.start(0.0, [challenge])
    return m, Clock(m)


def test_blink_challenge_is_not_passed_by_head_turns():
    m, clock = _single(BLINK)
    clock.feed(OPEN_M, 5), clock.feed(LEFT_M, 8), clock.feed(RIGHT_M, 8)
    assert m.result is None


def test_a_forced_challenge_list_is_used_as_given():
    m = ChallengeManager(rng=random.Random(0))
    m.start(0.0, [TURN_RIGHT, BLINK])
    assert m.challenges == [TURN_RIGHT, BLINK] and m.status(0.0).challenge == TURN_RIGHT


@pytest.mark.parametrize("bad", [[], ["nod"], [BLINK, "jump"]])
def test_a_forced_challenge_list_must_be_valid(bad):
    with pytest.raises(ValueError):
        ChallengeManager().start(0.0, bad)


def test_turning_the_wrong_way_is_ignored_by_default_and_the_right_way_still_passes():
    m, clock = _single(TURN_LEFT)
    clock.feed(OPEN_M, 5), clock.feed(RIGHT_M, 6), clock.feed(OPEN_M, 5)    # wrong way first
    assert m.result is None
    clock.feed(LEFT_M, 6)
    assert m.result is not None and m.result.passed


def test_turning_the_wrong_way_fails_when_the_strict_option_is_on():
    m, clock = _single(TURN_LEFT, fail_on_wrong_direction=True)
    clock.feed(OPEN_M, 5), clock.feed(RIGHT_M, 6)
    assert m.result is not None and not m.result.passed
    assert m.result.failure_reason == "wrong_direction:turn_left"


def test_missing_measurements_just_wait():
    m, clock = _single(BLINK)
    clock.feed(None, 30)
    assert m.result is None


def test_must_start_before_update():
    m = ChallengeManager()
    with pytest.raises(RuntimeError):
        m.update(0.0, OPEN_M)
    with pytest.raises(RuntimeError):
        m.status(0.0)


def test_abort_ends_with_the_given_reason_and_is_harmless_twice():
    m, clock = make(1)
    m.abort(1.0, "user_quit")
    assert m.result.failure_reason == "user_quit"
    m.abort(2.0, "something_else")
    assert m.result.failure_reason == "user_quit"


# ---------------- best frame ----------------
def test_best_frame_is_the_straightest_open_eyed_big_face():
    m, clock = make(5)
    marker = lambda v: np.full((10, 10, 3), v, dtype=np.uint8)
    # candidates: eyes closed (unusable), turned (unusable), slightly off-centre, small, perfect
    m.update(0.00, Measurement(0.05, 0.5, 0.4), marker(1))
    m.update(0.03, Measurement(0.30, 0.72, 0.4), marker(2))
    m.update(0.06, Measurement(0.30, 0.55, 0.3), marker(3))
    m.update(0.09, Measurement(0.30, 0.50, 0.1), marker(4))
    m.update(0.12, Measurement(0.30, 0.50, 0.3), marker(5))
    clock.t = 0.15
    for ch in list(m.challenges):
        clock.do(ch)
    assert m.result.passed and int(m.result.best_frame[0, 0, 0]) == 5


def test_best_frame_is_a_copy_so_later_changes_do_not_alter_it():
    m, clock = make(5)
    frame = np.zeros((10, 10, 3), dtype=np.uint8)
    m.update(0.0, OPEN_M, frame)
    frame[:] = 255
    for ch in list(m.challenges):
        clock.t = 0.1
        clock.do(ch)
    assert int(m.result.best_frame.max()) == 0


def test_passing_without_any_usable_frame_fails_safely():
    m, clock = make(5)
    bad_open = Measurement(ear=0.30, yaw_ratio=0.5, face_width_ratio=0.3)
    # no frame images are ever given -> there is nothing to hand to face recognition
    for ch in list(m.challenges):
        for meas, n in [(bad_open, 5)] + ([(CLOSED_M, 4), (bad_open, 3)] if ch == BLINK else
                                          [(LEFT_M if ch == TURN_LEFT else RIGHT_M, 6), (bad_open, 5)]):
            for _ in range(n):
                m.update(clock.t, meas, None)
                clock.t += DT
    assert m.result is not None and not m.result.passed and m.result.failure_reason == "no_usable_frame"


def test_result_events_are_recorded():
    m, clock = make(2)
    for ch in list(m.challenges):
        clock.do(ch)
    names = [e for _, e in m.result.events]
    assert names[0].startswith("start:") and names[-1] == "pass" and sum(n.startswith("done:") for n in names) == 2
