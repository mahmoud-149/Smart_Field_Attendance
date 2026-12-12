"""
challenge.py  --  task B12   (the challenge manager)
====================================================
"Liveness" = proving the thing in front of the camera is a live person and not
a photo or a video. We do it with random challenges: the system asks for 2
different actions picked at random from {blink, turn left, turn right}. A
photo cannot respond, and a video recorded earlier cannot know which actions
will be asked or in what order.

The manager is a small state machine. It does NOT read the camera or the
clock itself: you give it the time `t` and the measurements of every frame.
That makes it easy to test.

        mgr = ChallengeManager(cfg)
        mgr.start(t)
        every frame:  status = mgr.update(t, measurement, frame)
        when status.done:  mgr.result  ->  ChallengeResult
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import List, Optional, Sequence, Tuple

import numpy as np

from ai.liveness.blink import BlinkDetector
from ai.liveness.config import CONFIG, Config
from ai.liveness.head_turn import LEFT, RIGHT, HeadTurnDetector

BLINK = "blink"
TURN_LEFT = "turn_left"
TURN_RIGHT = "turn_right"
ALL_CHALLENGES = (BLINK, TURN_LEFT, TURN_RIGHT)

INSTRUCTIONS = {
    BLINK: "Blink once",
    TURN_LEFT: "Turn your head to YOUR LEFT",
    TURN_RIGHT: "Turn your head to YOUR RIGHT",
}


@dataclass(frozen=True)
class Measurement:
    """What the camera pipeline measured in ONE frame (one visible face)."""
    ear: float                  # eye aspect ratio (average of both eyes)
    yaw_ratio: float            # nose position between the cheeks (0.5 = straight)
    face_width_ratio: float = 0.3   # face width / frame width (bigger = closer)


@dataclass
class ChallengeResult:
    """The result object required by task B12."""
    passed: bool
    challenges_used: List[str]
    best_frame: Optional[np.ndarray]     # best frame for face recognition (frontal, eyes open, big)
    failure_reason: Optional[str]
    duration_s: float
    events: List[Tuple[float, str]] = field(default_factory=list)


@dataclass(frozen=True)
class ChallengeStatus:
    index: int                       # 0-based number of the current challenge
    challenge: Optional[str]         # e.g. "blink"; None when finished
    instruction: str                 # text to show on screen
    remaining_s: float               # seconds left for the current challenge
    done: bool
    passed: Optional[bool]           # None until done


class ChallengeManager:
    def __init__(self, cfg: Config = CONFIG, rng: Optional[random.Random] = None):
        self.cfg = cfg
        # SystemRandom = unpredictable. (An attacker must not be able to guess the
        # sequence.) Tests pass a seeded random.Random to get repeatable results.
        self._rng = rng if rng is not None else random.SystemRandom()
        self._started = False
        self._result: Optional[ChallengeResult] = None
        self.challenges: List[str] = []

    # ------------------------------------------------------------------
    def start(self, t: float, challenges: Optional[Sequence[str]] = None) -> None:
        """Begin the first challenge at time t.
        Normally leave `challenges` empty: they are then drawn at random.
        Passing a list forces the order (used by tests and by docs/golden_vectors.json)."""
        if challenges is None:
            chosen = self._rng.sample(ALL_CHALLENGES, self.cfg.challenge_count)
        else:
            chosen = list(challenges)
            if not chosen or any(c not in ALL_CHALLENGES for c in chosen):
                raise ValueError(f"challenges must be a non-empty list of {ALL_CHALLENGES}")
        self.challenges = chosen
        self._started = True
        self._result = None
        self._t0 = t
        self._index = 0
        self._events: List[Tuple[float, str]] = []
        self._best_score = -1.0
        self._best_frame: Optional[np.ndarray] = None
        self._begin_challenge(t)

    def _begin_challenge(self, t: float) -> None:
        challenge = self.challenges[self._index]
        self._deadline = t + self.cfg.challenge_timeout_s
        self._blink = BlinkDetector(self.cfg) if challenge == BLINK else None
        self._turn = HeadTurnDetector(self.cfg) if challenge != BLINK else None
        self._events.append((t, f"start:{challenge}"))

    @property
    def result(self) -> Optional[ChallengeResult]:
        return self._result

    # ------------------------------------------------------------------
    def _frame_score(self, m: Measurement) -> float:
        """How good is this frame for face recognition? -1 = unusable."""
        cfg = self.cfg
        if m.ear < cfg.ear_threshold + cfg.ear_reopen_margin:
            return -1.0                                   # eyes not clearly open
        deviation = abs(m.yaw_ratio - cfg.yaw_center)
        if deviation > cfg.yaw_neutral_band:
            return -1.0                                   # not looking straight
        frontality = 1.0 - deviation / cfg.yaw_neutral_band   # 1 = perfectly straight
        return 0.5 * frontality + min(m.face_width_ratio, 0.6)

    def _finish(self, t: float, passed: bool, reason: Optional[str]) -> None:
        self._events.append((t, "pass" if passed else f"fail:{reason}"))
        self._result = ChallengeResult(passed, list(self.challenges), self._best_frame,
                                       reason, t - self._t0, list(self._events))

    def _status(self, t: float) -> ChallengeStatus:
        if self._result is not None:
            return ChallengeStatus(self._index, None, "", 0.0, True, self._result.passed)
        challenge = self.challenges[self._index]
        return ChallengeStatus(self._index, challenge, INSTRUCTIONS[challenge],
                               max(0.0, self._deadline - t), False, None)

    def status(self, t: float) -> ChallengeStatus:
        if not self._started:
            raise RuntimeError("call start(t) first")
        return self._status(t)

    def abort(self, t: float, reason: str) -> None:
        """Stop early (camera error, user pressed quit, session time limit...)."""
        if self._started and self._result is None:
            self._finish(t, False, reason)

    # ------------------------------------------------------------------
    def update(self, t: float, m: Optional[Measurement], frame: Optional[np.ndarray] = None
               ) -> ChallengeStatus:
        """Process one frame. m is None when there is no usable single face."""
        if not self._started:
            raise RuntimeError("call start(t) first")
        if self._result is not None:
            return self._status(t)

        challenge = self.challenges[self._index]
        if t > self._deadline:                            # frames after the deadline do not count
            self._finish(t, False, f"timeout:{challenge}")
            return self._status(t)

        if m is not None and frame is not None:
            score = self._frame_score(m)
            if score > self._best_score:
                self._best_score, self._best_frame = score, frame.copy()

        success = False
        if challenge == BLINK:
            if self._blink.update(m.ear if m is not None else None):
                success = True
        else:
            turn = self._turn.update(m.yaw_ratio if m is not None else None)
            expected = LEFT if challenge == TURN_LEFT else RIGHT
            if turn == expected:
                success = True
            elif turn is not None and self.cfg.fail_on_wrong_direction:
                self._finish(t, False, f"wrong_direction:{challenge}")
                return self._status(t)

        if success:
            self._events.append((t, f"done:{challenge}"))
            self._index += 1
            if self._index >= len(self.challenges):
                if self._best_frame is None:
                    self._finish(t, False, "no_usable_frame")
                else:
                    self._finish(t, True, None)
            else:
                self._begin_challenge(t)
        return self._status(t)
