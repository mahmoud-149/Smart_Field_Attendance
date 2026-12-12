"""
liveness_session.py  --  glue: one-face continuity (B13) + challenges (B12)
===========================================================================
Turns "faces found in this frame" into "measurements" and feeds them to the
continuity tracker and the challenge manager. This is what the webcam tools,
the trial runner and run_checkin.py all use.

        session = LivenessSession(cfg)
        session.start(t)
        every frame:   status = session.step(t, frame, faces)
        when status.done:   session.result  ->  LivenessResult
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from typing import List, Optional, Sequence, Tuple

import numpy as np

from ai.liveness.challenge import ChallengeManager, Measurement
from ai.liveness.config import CONFIG, Config
from ai.liveness.continuity import ContinuityTracker, EmbedFn, IdentityCheck, SimilarityFn
from ai.liveness.ear import face_ear
from ai.liveness.head_turn import yaw_ratio
from ai.liveness.landmarks import FaceObservation


@dataclass
class LivenessResult:
    passed: bool
    challenges_used: List[str]
    best_frame: Optional[np.ndarray]
    failure_reason: Optional[str]
    duration_s: float
    identity: IdentityCheck
    events: List[Tuple[float, str]] = field(default_factory=list)


@dataclass(frozen=True)
class SessionStatus:
    challenge: Optional[str]
    instruction: str
    remaining_s: float
    challenge_index: int
    done: bool
    passed: Optional[bool]
    failure_reason: Optional[str]
    face_count: int
    ear: Optional[float]
    yaw_ratio: Optional[float]


class LivenessSession:
    def __init__(self, cfg: Config = CONFIG, rng: Optional[random.Random] = None,
                 embed_fn: Optional[EmbedFn] = None, similarity_fn: Optional[SimilarityFn] = None):
        self.cfg = cfg
        self.continuity = ContinuityTracker(cfg, embed_fn, similarity_fn)
        self.challenges = ChallengeManager(cfg, rng)
        self.result: Optional[LivenessResult] = None
        self._ear: Optional[float] = None
        self._yaw: Optional[float] = None
        self._face_count = 0
        self._t0 = 0.0

    # ------------------------------------------------------------------
    def start(self, t: float) -> None:
        self.continuity.reset()
        self.challenges.start(t)
        self.result = None
        self._ear = self._yaw = None
        self._face_count = 0
        self._t0 = t

    def status(self, t: float) -> SessionStatus:
        cs = self.challenges.status(t)
        if self.result is not None:
            return SessionStatus(None, "", 0.0, cs.index, True, self.result.passed,
                                 self.result.failure_reason, self._face_count, self._ear, self._yaw)
        return SessionStatus(cs.challenge, cs.instruction, cs.remaining_s, cs.index, False, None,
                             None, self._face_count, self._ear, self._yaw)

    def abort(self, t: float, reason: str) -> None:
        if self.result is None:
            self._finish(t, False, reason)

    # ------------------------------------------------------------------
    def _measure(self, face: Optional[FaceObservation]) -> Optional[Measurement]:
        if face is None:
            return None
        try:
            _, _, ear = face_ear(face.points_px)
        except ValueError:
            return None
        ratio = yaw_ratio(face.points_px, mirror=self.cfg.mirror_input)
        if math.isnan(ratio):
            return None
        return Measurement(ear=ear, yaw_ratio=ratio,
                           face_width_ratio=face.width / max(face.frame_w, 1))

    def _finish(self, t: float, passed: bool, reason: Optional[str],
                identity: IdentityCheck = IdentityCheck(False)) -> None:
        self.challenges.abort(t, reason or "unknown")     # no effect if the manager already finished
        res = self.challenges.result
        events = list(res.events)
        if not passed and res.passed:                      # challenges passed, but identity check did not
            events.append((t, f"fail:{reason}"))
        self.result = LivenessResult(passed, res.challenges_used, res.best_frame,
                                     None if passed else reason, t - self._t0, identity, events)

    def step(self, t: float, frame: Optional[np.ndarray],
             faces: Sequence[FaceObservation]) -> SessionStatus:
        """Process ONE camera frame. `faces` = every face found in it."""
        if self.result is not None:
            return self.status(t)

        cont = self.continuity.update(faces)
        self._face_count = cont.face_count
        if not cont.ok:
            self._finish(t, False, cont.failure_reason)
            return self.status(t)

        if cont.face is not None and frame is not None:
            self.continuity.capture_reference(frame)       # who is here at the start?

        m = self._measure(cont.face)
        self._ear = m.ear if m else None
        self._yaw = m.yaw_ratio if m else None
        cs = self.challenges.update(t, m, frame)

        if cs.done:
            res = self.challenges.result
            if not res.passed:
                self._finish(t, False, res.failure_reason)
            else:
                self._finish_after_challenges(t, frame, cont.face is not None, res.best_frame)
        return self.status(t)

    def _finish_after_challenges(self, t: float, frame, face_visible: bool, best_frame) -> None:
        """Challenges passed. If Person A's embedding hook is connected, make sure
        the person at the END is the same person as at the START (swap attack)."""
        identity = IdentityCheck(False)
        if self.continuity.hook_connected:
            probe = frame if (face_visible and frame is not None) else best_frame
            identity = self.continuity.check_identity(probe) if probe is not None else IdentityCheck(False)
            if not identity.checked and best_frame is not None and probe is not best_frame:
                identity = self.continuity.check_identity(best_frame)
            if not identity.checked:
                return self._finish(t, False, "identity_unverifiable", identity)
            if not identity.same:
                return self._finish(t, False, "identity_changed", identity)
        self._finish(t, True, None, identity)
