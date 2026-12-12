"""
continuity.py  --  task B13   (one-face continuity)
====================================================
During the liveness challenges the camera must keep seeing the SAME single
person. Fails when:
  multiple_faces   a second face is visible (for a few frames in a row)
  face_lost        the face is missing for too long
  face_jump        the face teleports between two frames (a different person?)
  face_size_jump   the face suddenly becomes much bigger / smaller

Position and size are compared with the previous frame. The allowed movement
grows with the number of frames the face was missing, so a quick but real
movement is not punished.

THE HOOK for Person A's code (embedding comparison):
  capture_reference(frame)  -> remember who is in front of the camera at the start
  check_identity(frame)     -> compare with the person at the end
Both need an `embed_fn(frame) -> embedding` and a `similarity_fn(a, b) -> score`.
If they are not connected (stubs only), the identity check is reported as
"not checked" and nothing is silently assumed.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Callable, Optional, Sequence

from ai.liveness.config import CONFIG, Config
from ai.liveness.landmarks import FaceObservation

EmbedFn = Callable[[object], Optional[Sequence[float]]]
SimilarityFn = Callable[[Sequence[float], Sequence[float]], float]


@dataclass(frozen=True)
class ContinuityStatus:
    ok: bool
    failure_reason: Optional[str]
    face: Optional[FaceObservation]   # the single face, when exactly one is visible
    face_count: int


@dataclass(frozen=True)
class IdentityCheck:
    checked: bool                 # False = hook not connected or no embedding available
    score: Optional[float] = None
    same: Optional[bool] = None


class ContinuityTracker:
    def __init__(self, cfg: Config = CONFIG, embed_fn: Optional[EmbedFn] = None,
                 similarity_fn: Optional[SimilarityFn] = None):
        self.cfg = cfg
        self.embed_fn = embed_fn
        self.similarity_fn = similarity_fn
        self.reset()

    def reset(self) -> None:
        self._failed: Optional[str] = None
        self._lost = 0
        self._multi = 0
        self._last = None            # (centre_x, centre_y, width) of the last single face
        self._reference = None       # embedding of the person at the start

    # ------------------------------------------------------------------
    def _fail(self, reason: str, count: int) -> ContinuityStatus:
        self._failed = reason
        return ContinuityStatus(False, reason, None, count)

    def update(self, faces: Sequence[FaceObservation]) -> ContinuityStatus:
        """Call once per frame with ALL faces found in that frame."""
        cfg = self.cfg
        n = len(faces)
        if self._failed:
            return ContinuityStatus(False, self._failed, None, n)

        if n == 0:
            self._lost += 1
            self._multi = 0
            if self._lost > cfg.max_face_lost_frames:
                return self._fail("face_lost", 0)
            return ContinuityStatus(True, None, None, 0)

        if n >= 2:
            self._lost = 0
            self._multi += 1
            if self._multi >= cfg.multi_face_tolerance_frames:
                return self._fail("multiple_faces", n)
            return ContinuityStatus(True, None, None, n)

        # exactly one face
        self._multi = 0
        face = faces[0]
        cx, cy = face.center
        width = face.width
        if self._last is not None and self._last[2] > 0:
            last_cx, last_cy, last_w = self._last
            gap = self._lost + 1                      # frames since the face was last seen
            displacement = math.hypot(cx - last_cx, cy - last_cy) / last_w
            size_change = abs(width - last_w) / last_w
            if displacement > cfg.max_center_jump_ratio * gap:
                return self._fail("face_jump", 1)
            if size_change > cfg.max_size_change_ratio * gap:
                return self._fail("face_size_jump", 1)
        self._last = (cx, cy, width)
        self._lost = 0
        return ContinuityStatus(True, None, face, 1)

    # ------------------------------------------------------------------
    # identity hook (Person A's code plugs in here)
    # ------------------------------------------------------------------
    @property
    def hook_connected(self) -> bool:
        return self.embed_fn is not None and self.similarity_fn is not None

    def capture_reference(self, frame) -> bool:
        """Remember the person at the start. Returns True once a reference exists."""
        if not self.hook_connected:
            return False
        if self._reference is None:
            self._reference = self.embed_fn(frame)
        return self._reference is not None

    def check_identity(self, frame) -> IdentityCheck:
        """Compare the person in `frame` with the reference taken at the start."""
        if not self.hook_connected or self._reference is None:
            return IdentityCheck(checked=False)
        current = self.embed_fn(frame)
        if current is None:
            return IdentityCheck(checked=False)
        score = float(self.similarity_fn(self._reference, current))
        return IdentityCheck(True, score, score >= self.cfg.identity_min_similarity)
