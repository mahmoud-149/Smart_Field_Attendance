"""
ear.py  --  task B8 (the maths)
===============================
EAR = Eye Aspect Ratio (Soukupova & Cech, 2016). A number that says how OPEN an eye is.

Take 6 points around one eye:

        p2   p3
   p1             p4          p1, p4 = the two corners
        p6   p5               p2, p3 = upper eyelid     p5, p6 = lower eyelid

            |p2-p6| + |p3-p5|
   EAR  =  -------------------
               2 * |p1-p4|

Open eye  -> tall compared to its width  -> EAR about 0.25 to 0.35
Closed eye-> the eyelids meet            -> EAR close to 0

Because it is a RATIO, it does not change when you move closer to / farther
from the camera.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Optional, Tuple

import numpy as np

# MediaPipe landmark numbers for the six points of each eye, in the order p1..p6.
# "Right" / "left" are the PERSON's right and left eye.
RIGHT_EYE = (33, 160, 158, 133, 153, 144)
LEFT_EYE = (362, 385, 387, 263, 373, 380)


def eye_aspect_ratio(eye_points: np.ndarray) -> float:
    """EAR of one eye. eye_points: array of shape (6, 2) in order p1..p6 (pixels)."""
    p = np.asarray(eye_points, dtype=float)
    if p.shape != (6, 2):
        raise ValueError(f"expected shape (6, 2), got {p.shape}")
    horizontal = np.linalg.norm(p[0] - p[3])
    if horizontal < 1e-9:
        raise ValueError("eye corners coincide; cannot compute EAR")
    vertical = np.linalg.norm(p[1] - p[5]) + np.linalg.norm(p[2] - p[4])
    return float(vertical / (2.0 * horizontal))


def face_ear(points_px: np.ndarray) -> Tuple[float, float, float]:
    """(right_eye_EAR, left_eye_EAR, average) for one face (landmarks in pixels)."""
    right = eye_aspect_ratio(points_px[list(RIGHT_EYE)])
    left = eye_aspect_ratio(points_px[list(LEFT_EYE)])
    return right, left, (right + left) / 2.0


@dataclass(frozen=True)
class ThresholdSuggestion:
    ok: bool
    threshold: Optional[float]
    open_level: Optional[float]
    closed_level: Optional[float]
    message: str


def suggest_threshold(ear_values: Iterable[Optional[float]],
                      min_contrast: float = 0.08,
                      clamp: Tuple[float, float] = (0.10, 0.28)) -> ThresholdSuggestion:
    """Choose a FIRST EAR threshold from a recording of your own blinks (task B8).

    open level   = median EAR (you keep your eyes open most of the time)
    closed level = 3rd percentile (the lowest values = the blinks)
    threshold    = halfway between them.
    If the two levels are too close, you probably did not blink clearly or often
    enough, and no threshold is suggested.
    """
    values = np.array([v for v in ear_values if v is not None and not np.isnan(v)], dtype=float)
    if len(values) < 30:
        return ThresholdSuggestion(False, None, None, None, "Not enough frames (need at least 30).")
    open_level = float(np.median(values))
    closed_level = float(np.percentile(values, 3))
    contrast = open_level - closed_level
    if contrast < min_contrast:
        return ThresholdSuggestion(False, None, open_level, closed_level,
                                   f"Open ({open_level:.2f}) and closed ({closed_level:.2f}) levels are too "
                                   f"close. Blink slowly and clearly about 10 times, then record again.")
    threshold = float(np.clip(closed_level + 0.5 * contrast, *clamp))
    return ThresholdSuggestion(True, threshold, open_level, closed_level,
                               f"open about {open_level:.2f}, closed about {closed_level:.2f} "
                               f"-> suggested threshold {threshold:.2f}")
