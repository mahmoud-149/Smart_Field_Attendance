"""
config.py  --  task B5
======================
Every number that controls a decision lives in THIS file and nowhere else.

Why one place?
  * While testing (tasks B11, B18, B19) you will keep changing these numbers.
    If they were hidden inside the code you would have to hunt for them.
  * The mobile developer needs the same list (see docs/mapping.md) to re-tune
    them on a real phone.

IMPORTANT: every value is a FIRST GUESS. Tune them from your own measurements:
the EAR plot (B8), the failure notes (B11), the volunteer tests (B19).
After changing a number, run `pytest` again (task B18).

The dataclass is "frozen": no function can change a threshold by accident.
"""
from dataclasses import dataclass, replace


@dataclass(frozen=True)
class Config:
    # ------------------------------------------------------------------
    # GPS / geofence
    # ------------------------------------------------------------------
    # GPS gives "accuracy_m": the real position is probably within this many
    # metres of the reported point. A reading worse (bigger) than this limit
    # is not trusted.
    max_gps_accuracy_m: float = 50.0

    # ------------------------------------------------------------------
    # Blink detection (EAR = Eye Aspect Ratio, see ear.py)
    # ------------------------------------------------------------------
    ear_threshold: float = 0.21        # EAR below this = eye closed (tune from your EAR plot, B8)
    ear_reopen_margin: float = 0.02    # hysteresis: eye counts as open again only above threshold + margin
    blink_min_closed_frames: int = 2   # closed for fewer frames than this = noise, not a blink
    blink_max_closed_frames: int = 30  # closed for more frames than this = eyes held shut, not a blink
    blink_refractory_frames: int = 3   # after a blink, ignore new closures for this many frames

    # ------------------------------------------------------------------
    # Head-turn detection (yaw ratio, see head_turn.py)
    # yaw ratio = how far the nose is between the two cheeks (0.5 = looking straight)
    # ------------------------------------------------------------------
    yaw_center: float = 0.5            # ratio when looking straight at the camera
    yaw_turn_delta: float = 0.15       # |ratio - center| must exceed this to count as a turn
    yaw_neutral_band: float = 0.08     # |ratio - center| below this = "looking straight"
    yaw_hold_frames: int = 3           # the turn must last this many frames in a row
    neutral_hold_frames: int = 3       # must look straight this many frames before a turn counts
    mirror_input: bool = False         # set True ONLY if your camera frames are already mirrored

    # ------------------------------------------------------------------
    # Challenges (challenge.py)
    # ------------------------------------------------------------------
    challenge_count: int = 2           # how many random challenges per check-in
    challenge_timeout_s: float = 6.0   # time allowed for EACH challenge
    fail_on_wrong_direction: bool = False  # True = turning the wrong way fails at once (stricter, see B18)

    # ------------------------------------------------------------------
    # One-face continuity (continuity.py)
    # ------------------------------------------------------------------
    max_face_lost_frames: int = 15       # face missing for more frames than this = fail
    multi_face_tolerance_frames: int = 3  # a 2nd face for this many frames in a row = fail
    max_center_jump_ratio: float = 0.5   # face centre moved more than this x face width in 1 frame = fail
    max_size_change_ratio: float = 0.4   # face width changed more than this fraction in 1 frame = fail
    identity_min_similarity: float = 0.5  # same-person score between start and end (set with Person A)

    # ------------------------------------------------------------------
    # Retry rule (decision.py)
    # ------------------------------------------------------------------
    max_attempts: int = 3              # attempts allowed before falling back to manual review

    # ------------------------------------------------------------------
    # GPS movement checks (movement_checks.py)
    # ------------------------------------------------------------------
    max_speed_mps: float = 50.0        # faster than this (m/s) is impossible for a worker (= 180 km/h)
    jump_distance_m: float = 1000.0    # a single hop this long AND impossibly fast = "location jump"
    frozen_min_samples: int = 10       # this many identical fixes in a row ...
    frozen_min_duration_s: float = 10.0  # ... lasting at least this long = frozen location
    frozen_max_spread_m: float = 0.1   # fixes closer than this to each other count as "identical"
    perfect_accuracy_m: float = 1.0    # real phone GPS is never this good, all the time
    perfect_accuracy_min_samples: int = 5

    # ------------------------------------------------------------------
    # Clock check (clock_checks.py)
    # ------------------------------------------------------------------
    clock_max_skew_s: float = 120.0    # device clock may differ from the server clock by this much

    # ------------------------------------------------------------------
    # Camera
    # ------------------------------------------------------------------
    min_fps: float = 15.0              # below this blinks can be missed (checked in liveness_webcam.py)


CONFIG = Config()


def with_overrides(**changes) -> Config:
    """Return a copy of the default CONFIG with some values changed (handy in tests)."""
    return replace(CONFIG, **changes)
