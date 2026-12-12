"""
head_turn.py  --  task B10
==========================
Detects the person turning their head to THEIR OWN left or right.

Idea (from the task plan): look at where the NOSE is between the two sides of
the face. Looking straight, the nose is in the middle. Turning the head moves
the nose toward the side you turn to.

    yaw ratio = (nose_x - x of person's RIGHT cheek) / (x of LEFT cheek - x of RIGHT cheek)

    about 0.50  looking straight
    bigger  (> 0.5 + delta)  turned to the person's LEFT
    smaller (< 0.5 - delta)  turned to the person's RIGHT

(MediaPipe landmark 234 = person's right cheek edge, 454 = person's left cheek
edge, 1 = tip of the nose. Checked on real photos, see docs/mapping.md.)

Warning: the ratio is a 2D approximation of the real head angle. It is good
enough for "did the head turn clearly?", not for measuring degrees.
"""
from __future__ import annotations

import math
from typing import Optional

import numpy as np

from ai.liveness.config import CONFIG, Config

NOSE_TIP = 1
RIGHT_CHEEK = 234   # person's right side of the face
LEFT_CHEEK = 454    # person's left side of the face

LEFT = "left"
RIGHT = "right"


def yaw_ratio(points_px: np.ndarray, mirror: bool = False) -> float:
    """Yaw ratio of one face (landmarks in pixels). NaN if the face is edge-on.
    mirror=True flips left/right, for cameras whose frames are already mirrored."""
    x_nose = float(points_px[NOSE_TIP, 0])
    x_right = float(points_px[RIGHT_CHEEK, 0])
    x_left = float(points_px[LEFT_CHEEK, 0])
    width = x_left - x_right
    if abs(width) < 1e-6:
        return float("nan")
    ratio = (x_nose - x_right) / width
    return 1.0 - ratio if mirror else ratio


class HeadTurnDetector:
    """Turns a stream of yaw ratios into "turned left" / "turned right" events.

    Rules (all numbers in config.py):
      * The person must first look STRAIGHT for neutral_hold_frames frames
        ("armed"). This stops someone who starts already turned from passing.
      * Then the ratio must stay beyond center +/- yaw_turn_delta for
        yaw_hold_frames frames in a row.
      * After an event the detector must see "straight" again before the next.
    """

    def __init__(self, cfg: Config = CONFIG):
        self.cfg = cfg
        self.reset()

    def reset(self) -> None:
        self._armed = False
        self._neutral_run = 0
        self._left_run = 0
        self._right_run = 0

    def update(self, ratio: Optional[float]) -> Optional[str]:
        """Feed ONE frame's yaw ratio. Returns "left", "right" or None."""
        cfg = self.cfg
        if ratio is None or math.isnan(ratio):
            self._neutral_run = self._left_run = self._right_run = 0
            return None

        deviation = ratio - cfg.yaw_center
        if abs(deviation) <= cfg.yaw_neutral_band:
            self._neutral_run += 1
            self._left_run = self._right_run = 0
            if self._neutral_run >= cfg.neutral_hold_frames:
                self._armed = True
            return None

        self._neutral_run = 0
        if not self._armed:
            return None

        if deviation >= cfg.yaw_turn_delta:
            self._left_run += 1
            self._right_run = 0
            if self._left_run >= cfg.yaw_hold_frames:
                self._armed = False
                self._left_run = 0
                return LEFT
        elif deviation <= -cfg.yaw_turn_delta:
            self._right_run += 1
            self._left_run = 0
            if self._right_run >= cfg.yaw_hold_frames:
                self._armed = False
                self._right_run = 0
                return RIGHT
        else:
            self._left_run = self._right_run = 0   # a partial turn: not enough
        return None
