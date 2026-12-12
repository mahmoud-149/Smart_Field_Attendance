"""Tests that use the REAL MediaPipe model. They are skipped automatically unless you have:
  1. downloaded the model:   python ai/liveness/download_model.py     (or set FACE_LANDMARKER_MODEL)
  2. a photo of a face looking at the camera, saved as shared/data/sample_face.jpg   (or set SAMPLE_FACE_IMAGE)
Use a normal, un-mirrored photo of yourself with your eyes open."""
import os
from pathlib import Path

import numpy as np
import pytest

from ai.liveness.ear import face_ear
from ai.liveness.head_turn import yaw_ratio
from ai.liveness.landmarks import DEFAULT_MODEL_PATH, FaceLandmarkProvider

ROOT = Path(__file__).resolve().parents[3]
MODEL = Path(os.environ.get("FACE_LANDMARKER_MODEL") or DEFAULT_MODEL_PATH)
SAMPLE = Path(os.environ.get("SAMPLE_FACE_IMAGE") or ROOT / "shared" / "data" / "sample_face.jpg")


def test_a_missing_model_gives_a_helpful_error(tmp_path):
    with pytest.raises(FileNotFoundError, match="download_model.py"):
        FaceLandmarkProvider(model_path=str(tmp_path / "nope.task"))


needs_real = pytest.mark.skipif(not (MODEL.exists() and SAMPLE.exists()),
                                reason="needs the model file and shared/data/sample_face.jpg")


@pytest.fixture(scope="module")
def provider():
    p = FaceLandmarkProvider(model_path=str(MODEL))
    yield p
    p.close()


@pytest.fixture(scope="module")
def photo():
    import cv2
    img = cv2.imread(str(SAMPLE))
    assert img is not None, f"cannot read {SAMPLE}"
    return img


@needs_real
def test_the_provider_finds_one_face_with_478_landmarks(provider, photo):
    faces = provider.process(photo, 0.0)
    assert len(faces) == 1 and faces[0].points_px.shape == (478, 2)


@needs_real
def test_landmark_numbers_are_where_the_code_assumes(provider, photo):
    """Person's right eye / cheek must be on the LEFT of a normal (un-mirrored) picture."""
    pts = provider.process(photo, 0.1)[0].points_px
    assert pts[33, 0] < pts[133, 0] < pts[362, 0] < pts[263, 0]      # eye corners, left to right
    assert pts[234, 0] < pts[1, 0] < pts[454, 0]                      # cheek, nose, cheek


@needs_real
def test_ear_and_yaw_of_a_real_face_are_plausible(provider, photo):
    pts = provider.process(photo, 0.2)[0].points_px
    ear = face_ear(pts)[2]
    assert 0.12 < ear < 0.55                                         # open eyes
    assert 0.2 < yaw_ratio(pts) < 0.8


@needs_real
def test_the_provider_keeps_working_over_many_frames(provider, photo):
    for i in range(10):
        assert len(provider.process(photo, 1.0 + i / 30)) == 1


@needs_real
def test_same_timestamp_twice_does_not_crash(provider, photo):
    provider.process(photo, 5.0)
    provider.process(photo, 5.0)


# ---------------------------------------------------------------------------
# Integration: real landmarks -> liveness session
# NOTE: this feeds a still picture as if it were video (a DIGITAL replay of one frame).
# It is a sanity check of the pipeline. It is NOT the physical printed-photo attack
# test (task B17), which needs a real printed photo in front of a real webcam.
# ---------------------------------------------------------------------------
class _StillCapture:
    def __init__(self, image, n):
        self.image, self.n = image, n

    def read(self):
        if self.n <= 0:
            return False, None
        self.n -= 1
        return True, self.image.copy()


class _Clock:
    def __init__(self, step=1 / 30):
        self.t, self.step = -step, step

    def __call__(self):
        self.t += self.step
        return self.t


@needs_real
@pytest.mark.parametrize("seed", [1, 2, 3])
def test_a_still_picture_fed_as_video_never_passes_liveness(provider, photo, seed):
    import random
    from ai.liveness.camera_loop import run_live
    from ai.liveness.liveness_session import LivenessSession
    session = LivenessSession(rng=random.Random(seed))
    result, _ = run_live(session, provider, _StillCapture(photo, 400), show=False,
                         max_seconds=30, clock=_Clock())
    assert not result.passed and result.failure_reason.startswith("timeout:")
