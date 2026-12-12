"""
blink.py  --  task B9
=====================
Turns a stream of EAR numbers (one per video frame) into "a blink just happened" events.

A blink = EAR drops below the threshold for a few frames, then goes back up.

Debouncing = protecting against noise so that jitter is not counted as a blink:
  1. MIN closed frames: a one-frame dip is noise.
  2. MAX closed frames: eyes held shut for a long time are not a blink.
  3. HYSTERESIS: once closed, the eye only counts as open again after EAR rises
     above threshold + margin. (Without this, an EAR hovering around the
     threshold would flicker open/closed and make many fake blinks.)
  4. REFRACTORY period: right after a blink, new closures are ignored for a few frames.
  5. A missing measurement (face lost) cancels any closure in progress, so
     "face lost then found again" can never look like a blink.

All the numbers come from config.py.
"""
from __future__ import annotations

import math
from typing import Optional

from ai.liveness.config import CONFIG, Config


class BlinkDetector:
    def __init__(self, cfg: Config = CONFIG):
        self.cfg = cfg
        self.reset()

    def reset(self) -> None:
        self.blink_count = 0
        self._is_closed = False
        self._closed_frames = 0
        self._cooldown = 0

    def update(self, ear: Optional[float]) -> bool:
        """Feed ONE frame's EAR. Returns True on the frame where a blink completes."""
        cfg = self.cfg
        in_cooldown = self._cooldown > 0
        if in_cooldown:
            self._cooldown -= 1

        if ear is None or math.isnan(ear):
            self._is_closed = False
            self._closed_frames = 0
            return False

        if not self._is_closed:
            # Eye is open: wait for it to close.
            if ear < cfg.ear_threshold and not in_cooldown:
                self._is_closed = True
                self._closed_frames = 1
            return False

        # Eye is closed: stay closed until EAR rises above threshold + margin.
        if ear < cfg.ear_threshold + cfg.ear_reopen_margin:
            self._closed_frames += 1
            return False

        # Eye has re-opened: was it a real blink?
        frames = self._closed_frames
        self._is_closed = False
        self._closed_frames = 0
        if cfg.blink_min_closed_frames <= frames <= cfg.blink_max_closed_frames:
            self.blink_count += 1
            self._cooldown = cfg.blink_refractory_frames
            return True
        return False
