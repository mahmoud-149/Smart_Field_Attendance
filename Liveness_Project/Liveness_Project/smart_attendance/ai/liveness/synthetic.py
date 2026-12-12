"""
synthetic.py  --  a SIMULATED face and a SIMULATED user (no camera needed)
==========================================================================
Used for two things only:
  1. automatic tests (pytest) of the logic, in a computer with no webcam;
  2. a dry run of run_checkin.py / trial_runner.py with --simulate.

!!  Simulations are NOT evidence. They only prove the code reacts the way the
!!  code was designed to react. Results for the report (attack table, pass
!!  rates) must come from REAL webcam tests with real people (B17, B19).
"""
from __future__ import annotations

from typing import List, Optional

import numpy as np

from ai.liveness.ear import LEFT_EYE, RIGHT_EYE
from ai.liveness.head_turn import LEFT_CHEEK, NOSE_TIP, RIGHT_CHEEK
from ai.liveness.landmarks import FaceObservation

N_LANDMARKS = 478
OPEN_EAR = 0.30  # EAR of a fully open synthetic eye


def make_face(cx: float = 320.0, cy: float = 240.0, width: float = 200.0,
              yaw_ratio: float = 0.5, eye_open: float = 1.0,
              frame_w: int = 640, frame_h: int = 480) -> FaceObservation:
    """Build a fake face. eye_open: 1.0 = open (EAR 0.30), 0.0 = closed (EAR 0).
    yaw_ratio: 0.5 = looking straight, >0.5 = turned to the person's left."""
    pts = np.tile(np.array([cx, cy], dtype=np.float32), (N_LANDMARKS, 1))
    x_right = cx - width / 2          # person's right cheek (left side of a non-mirrored image)
    x_left = cx + width / 2
    pts[RIGHT_CHEEK] = (x_right, cy)
    pts[LEFT_CHEEK] = (x_left, cy)
    pts[NOSE_TIP] = (x_right + yaw_ratio * width, cy + 0.12 * width)
    pts[10] = (cx, cy - 0.70 * width)      # top of the head
    pts[152] = (cx, cy + 0.75 * width)     # chin

    eye_y = cy - 0.12 * width
    eye_w = 0.20 * width
    gap = eye_open * OPEN_EAR * eye_w      # vertical opening of the eye

    def place(indices, x_p1, direction):
        p1, p2, p3, p4, p5, p6 = indices
        x1 = x_p1
        x4 = x_p1 + direction * eye_w
        third = direction * eye_w / 3
        pts[p1] = (x1, eye_y)
        pts[p4] = (x4, eye_y)
        pts[p2] = (x1 + third, eye_y - gap / 2)
        pts[p3] = (x1 + 2 * third, eye_y - gap / 2)
        pts[p5] = (x1 + 2 * third, eye_y + gap / 2)
        pts[p6] = (x1 + third, eye_y + gap / 2)

    # person's right eye: outer corner (p1) on the far left, inner corner (p4) towards the nose
    place(RIGHT_EYE, cx - 0.28 * width, +1)
    # person's left eye: inner corner (p1) near the nose, outer corner (p4) on the far right
    place(LEFT_EYE, cx + 0.08 * width, +1)
    return FaceObservation(pts, frame_w, frame_h)


class SimulatedUser:
    """A scripted person in front of the camera that reacts to the instructions.

    behaviors:
      good            does what is asked, about reaction_s after the instruction appears
      static_photo    never moves or blinks (like a printed photo)
      wrong_direction turns the opposite way to the one asked
      two_faces       like "good", but a second face appears at event_t seconds
      swap            like "good", but the face jumps to a new place at event_t (another person)
      face_lost       like "good", but the face disappears at event_t for 2 seconds
    """
    BEHAVIORS = ("good", "static_photo", "wrong_direction", "two_faces", "swap", "face_lost")

    def __init__(self, behavior: str = "good", seed: int = 0, reaction_s: float = 0.5,
                 blink_s: float = 0.17, turn_ramp_s: float = 0.4, turn_hold_s: float = 0.5,
                 turn_amplitude: float = 0.22, event_t: float = 1.0,
                 frame_w: int = 640, frame_h: int = 480):
        if behavior not in self.BEHAVIORS:
            raise ValueError(f"unknown behavior {behavior!r}; choose from {self.BEHAVIORS}")
        self.behavior = behavior
        self.reaction_s, self.blink_s = reaction_s, blink_s
        self.turn_ramp_s, self.turn_hold_s = turn_ramp_s, turn_hold_s
        self.turn_amplitude, self.event_t = turn_amplitude, event_t
        self.frame_w, self.frame_h = frame_w, frame_h
        self._rng = np.random.default_rng(seed)
        self._current: Optional[str] = None
        self._t_instruction = 0.0

    def _action(self, challenge: str, dt: float):
        """(yaw_ratio, eye_open) at dt seconds after the user started reacting."""
        if dt < 0 or self.behavior == "static_photo":
            return 0.5, 1.0
        if challenge == "blink":
            return 0.5, (0.0 if dt < self.blink_s else 1.0)
        direction = 1.0 if challenge == "turn_left" else -1.0
        if self.behavior == "wrong_direction":
            direction = -direction
        ramp, hold = self.turn_ramp_s, self.turn_hold_s
        if dt < ramp:
            frac = dt / ramp
        elif dt < ramp + hold:
            frac = 1.0
        elif dt < 2 * ramp + hold:
            frac = 1.0 - (dt - ramp - hold) / ramp
        else:
            frac = 0.0
        return 0.5 + direction * frac * self.turn_amplitude, 1.0

    def faces_at(self, t: float, challenge: Optional[str]) -> List[FaceObservation]:
        """The faces the camera would see at time t (seconds since the session began)."""
        if challenge != self._current:
            self._current, self._t_instruction = challenge, t
        ratio, openness = 0.5, 1.0
        if challenge is not None:
            ratio, openness = self._action(challenge, t - self._t_instruction - self.reaction_s)
        ratio += float(self._rng.normal(0, 0.005))            # a little sensor noise
        openness = float(np.clip(openness + self._rng.normal(0, 0.03), 0.0, 1.2)) if openness > 0 else 0.0

        cx, cy, width = self.frame_w / 2, self.frame_h / 2, 200.0
        if self.behavior == "swap" and t >= self.event_t:
            cx += 1.2 * width                      # a different person appears elsewhere
        if self.behavior == "face_lost" and self.event_t <= t < self.event_t + 2.0:
            return []
        faces = [make_face(cx, cy, width, ratio, openness, self.frame_w, self.frame_h)]
        if self.behavior == "two_faces" and t >= self.event_t:
            faces.append(make_face(80.0, 120.0, 90.0, 0.5, 1.0, self.frame_w, self.frame_h))
        return faces
